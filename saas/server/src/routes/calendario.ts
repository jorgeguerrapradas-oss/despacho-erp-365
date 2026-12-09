import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { ah, invalido, noEncontrado, prohibido } from '../lib/errores.js';
import { exigirExpediente, filtroExpedientes, requiere, veTodo } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { actualizar, insertar } from '../lib/sql.js';
import { bool, fechaReq, id, txt, txtReq } from '../lib/validacion.js';

export const calendarioRouter = Router();

const TIPOS = ['fiscal', 'laboral', 'contrato', 'administrativo', 'subsanacion', 'expediente', 'itv', 'cita', 'tarea', 'otro'] as const;
const esquema = z.object({
  titulo: txtReq(300),
  descripcion: txt(3000),
  tipo: z.enum(TIPOS),
  fecha: fechaReq,
  hora: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable()).optional(),
  departamento_id: id,
  cliente_id: id,
  expediente_id: id,
  vehiculo_id: id,
  trabajador_id: id,
  avisos_dias: z.array(z.coerce.number().int().min(0).max(365)).default([30, 15, 7, 3, 1]),
  critico: bool.optional(),
  completado: bool.optional(),
  destinatarios: z.array(z.coerce.number().int().positive()).default([]),
});

/** Eventos del calendario: vencimientos + tareas con fecha límite. */
calendarioRouter.get('/', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const desde = Q.desde, hasta = Q.hasta;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(hasta ?? '')) throw invalido('Indique desde y hasta (AAAA-MM-DD)');
  const params: unknown[] = [desde, hasta];
  const fExp = filtroExpedientes(req.user!, 'e', params);
  const w = [`v.fecha BETWEEN $1 AND $2`, `(v.expediente_id IS NULL OR ${fExp})`];
  if (!veTodo(req.user!)) { params.push(req.user!.departamento_id, req.user!.id); w.push(`(v.departamento_id IS NULL OR v.departamento_id = $${params.length - 1} OR EXISTS (SELECT 1 FROM vencimiento_destinatarios x WHERE x.vencimiento_id = v.id AND x.usuario_id = $${params.length}))`); }
  if (Q.departamento_id) { params.push(Q.departamento_id); w.push(`v.departamento_id = $${params.length}`); }
  if (Q.tipo) { params.push(Q.tipo.split(',')); w.push(`v.tipo = ANY($${params.length})`); }
  for (const k of ['expediente_id', 'cliente_id', 'vehiculo_id', 'trabajador_id']) if (Q[k]) { params.push(Q[k]); w.push(`v.${k} = $${params.length}`); }
  if (Q.ocultar_completados === 'true') w.push('NOT v.completado');
  if (Q.mios === 'true') { params.push(req.user!.id); w.push(`EXISTS (SELECT 1 FROM vencimiento_destinatarios x WHERE x.vencimiento_id = v.id AND x.usuario_id = $${params.length})`); }
  const venc = await q(`SELECT 'vencimiento' AS origen_evento, v.id, v.titulo, v.descripcion, v.tipo, v.fecha, v.hora, v.critico, v.completado, v.avisos_dias,
      v.departamento_id, v.cliente_id, v.expediente_id, v.vehiculo_id, v.trabajador_id, v.origen,
      d.codigo AS departamento_codigo, d.color AS departamento_color, c.nombre AS cliente, e.numero AS expediente_numero,
      (SELECT coalesce(json_agg(json_build_object('id', u.id, 'nombre', u.nombre)), '[]') FROM vencimiento_destinatarios x JOIN usuarios u ON u.id = x.usuario_id WHERE x.vencimiento_id = v.id) AS destinatarios
    FROM vencimientos v LEFT JOIN departamentos d ON d.id = v.departamento_id LEFT JOIN clientes c ON c.id = v.cliente_id LEFT JOIN expedientes e ON e.id = v.expediente_id
    WHERE ${w.join(' AND ')} ORDER BY v.fecha, v.hora NULLS FIRST`, params);
  let tareas: any[] = [];
  if (!Q.tipo || Q.tipo.split(',').includes('tarea')) {
    const p2: unknown[] = [desde, hasta];
    const f2 = filtroExpedientes(req.user!, 'e', p2);
    p2.push(req.user!.id);
    const w2 = [`t.fecha_limite BETWEEN $1 AND $2`, `((t.expediente_id IS NOT NULL AND ${f2}) OR t.responsable_id = $${p2.length} OR ${['admin', 'director'].includes(req.user!.rol) ? 'TRUE' : 'FALSE'})`];
    if (Q.departamento_id) { p2.push(Q.departamento_id); w2.push(`e.departamento_id = $${p2.length}`); }
    for (const k of ['expediente_id', 'cliente_id']) if (Q[k]) { p2.push(Q[k]); w2.push(`t.${k} = $${p2.length}`); }
    if (Q.vehiculo_id || Q.trabajador_id) w2.push('FALSE');
    if (Q.ocultar_completados === 'true') w2.push(`t.estado <> 'completada'`);
    if (Q.mios === 'true') { p2.push(req.user!.id); w2.push(`t.responsable_id = $${p2.length}`); }
    tareas = await q(`SELECT 'tarea' AS origen_evento, t.id, t.titulo, t.descripcion, 'tarea' AS tipo, t.fecha_limite AS fecha, NULL AS hora,
        t.prioridad = 'urgente' AS critico, t.estado = 'completada' AS completado, t.expediente_id, t.cliente_id,
        d.codigo AS departamento_codigo, d.color AS departamento_color, c.nombre AS cliente, e.numero AS expediente_numero, u.nombre AS responsable
      FROM tareas t LEFT JOIN expedientes e ON e.id = t.expediente_id LEFT JOIN departamentos d ON d.id = e.departamento_id
      LEFT JOIN clientes c ON c.id = t.cliente_id LEFT JOIN usuarios u ON u.id = t.responsable_id WHERE ${w2.join(' AND ')}`, p2);
  }
  res.json([...venc, ...tareas]);
}));

calendarioRouter.post('/vencimientos', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  if (d.expediente_id) {
    await exigirExpediente(req.user!, d.expediente_id);
    const e = await q1<any>('SELECT cliente_id, departamento_id FROM expedientes WHERE id = $1', [d.expediente_id]);
    d.cliente_id = d.cliente_id ?? e.cliente_id; d.departamento_id = d.departamento_id ?? e.departamento_id;
  }
  const { destinatarios, ...datos } = d;
  const v = await tx(async (c) => {
    const v = await insertar('vencimientos', { ...datos, origen: 'manual', created_by: req.user!.id }, c);
    const dest = destinatarios.length ? destinatarios : [req.user!.id];
    for (const u of dest) await q('INSERT INTO vencimiento_destinatarios VALUES ($1,$2) ON CONFLICT DO NOTHING', [v.id, u], c);
    return v;
  });
  await auditar(req, 'crear', 'vencimiento', v.id);
  res.status(201).json(v);
}));

calendarioRouter.put('/vencimientos/:id', requiere('escribir'), ah(async (req, res) => {
  const v = await q1<any>('SELECT * FROM vencimientos WHERE id = $1', [req.params.id]);
  if (!v) throw noEncontrado('Vencimiento');
  if (v.expediente_id) await exigirExpediente(req.user!, v.expediente_id);
  const d = esquema.partial().parse(req.body);
  if (v.origen !== 'manual' && (d.fecha || d.titulo || d.tipo)) {
    throw invalido('Este vencimiento se genera automáticamente; modifique su origen (expediente, contrato, vehículo o calendario fiscal). Puede marcarlo como completado o cambiar avisos y destinatarios.');
  }
  const { destinatarios, ...datos } = d;
  await tx(async (c) => {
    await actualizar('vencimientos', v.id, datos, c, false);
    if (destinatarios) {
      await q('DELETE FROM vencimiento_destinatarios WHERE vencimiento_id = $1', [v.id], c);
      for (const u of destinatarios) await q('INSERT INTO vencimiento_destinatarios VALUES ($1,$2) ON CONFLICT DO NOTHING', [v.id, u], c);
    }
  });
  res.json({ ok: true });
}));

calendarioRouter.delete('/vencimientos/:id', requiere('escribir'), ah(async (req, res) => {
  const v = await q1<any>('SELECT * FROM vencimientos WHERE id = $1', [req.params.id]);
  if (!v) throw noEncontrado('Vencimiento');
  if (v.origen !== 'manual') throw invalido('Los vencimientos automáticos no se eliminan: márquelos como completados.');
  if (v.created_by !== req.user!.id && !['admin', 'director', 'responsable'].includes(req.user!.rol)) throw prohibido();
  await q('DELETE FROM vencimientos WHERE id = $1', [v.id]);
  await auditar(req, 'eliminar', 'vencimiento', v.id);
  res.json({ ok: true });
}));
