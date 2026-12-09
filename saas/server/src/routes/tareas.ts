import { Router } from 'express';
import { z } from 'zod';
import { pool, q, q1, tx } from '../db.js';
import { ah, noEncontrado, prohibido } from '../lib/errores.js';
import { exigirExpediente, filtroExpedientes, requiere } from '../lib/auth.js';
import { actuacion, auditar, notificar } from '../lib/auditoria.js';
import { actualizar, insertar } from '../lib/sql.js';
import { PRIORIDADES, fecha, id, txt, txtReq } from '../lib/validacion.js';

export const tareasRouter = Router();

const ESTADOS = ['pendiente', 'en_curso', 'en_revision', 'completada'] as const;
const esquema = z.object({
  titulo: txtReq(300),
  descripcion: txt(5000),
  cliente_id: id,
  expediente_id: id,
  responsable_id: id,
  fecha_limite: fecha,
  recordatorio_at: z.preprocess((v) => (v === '' ? null : v), z.string().datetime({ local: true, offset: true }).nullable()).optional(),
  prioridad: z.enum(PRIORIDADES).default('media'),
  estado: z.enum(ESTADOS).default('pendiente'),
  orden: z.coerce.number().int().optional(),
});

const SELECT = `SELECT t.*, u.nombre AS responsable, c.nombre AS cliente, e.numero AS expediente_numero, e.asunto AS expediente_asunto,
    d.codigo AS departamento_codigo, d.color AS departamento_color, cr.nombre AS creado_por_nombre,
    (SELECT count(*)::int FROM tarea_comentarios k WHERE k.tarea_id = t.id) AS comentarios
  FROM tareas t LEFT JOIN usuarios u ON u.id = t.responsable_id LEFT JOIN clientes c ON c.id = t.cliente_id
  LEFT JOIN expedientes e ON e.id = t.expediente_id LEFT JOIN departamentos d ON d.id = e.departamento_id
  LEFT JOIN usuarios cr ON cr.id = t.creado_por`;

function visibles(req: any, params: unknown[]) {
  // Tareas de expedientes visibles, o sin expediente asignadas/creadas por el usuario (o todas para dirección)
  const f = filtroExpedientes(req.user, 'e', params);
  if (['admin', 'director'].includes(req.user.rol)) return 'TRUE';
  params.push(req.user.id);
  const p = `$${params.length}`;
  let dep = '';
  if (req.user.rol === 'responsable' && req.user.departamento_id) {
    params.push(req.user.departamento_id);
    dep = ` OR u.departamento_id = $${params.length}`;
  }
  return `((t.expediente_id IS NOT NULL AND ${f}) OR t.responsable_id = ${p} OR t.creado_por = ${p}${dep})`;
}

tareasRouter.get('/', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [visibles(req, params)];
  for (const k of ['responsable_id', 'cliente_id', 'expediente_id', 'prioridad']) if (Q[k]) { params.push(Q[k]); w.push(`t.${k} = $${params.length}`); }
  if (Q.estado) { params.push(Q.estado.split(',')); w.push(`t.estado = ANY($${params.length}::estado_tarea[])`); }
  if (Q.departamento_id) { params.push(Q.departamento_id); w.push(`e.departamento_id = $${params.length}`); }
  if (Q.mias === 'true') { params.push(req.user!.id); w.push(`t.responsable_id = $${params.length}`); }
  if (Q.pendientes === 'true') w.push(`t.estado <> 'completada'`);
  if (Q.vencidas === 'true') w.push(`t.estado <> 'completada' AND t.fecha_limite < current_date`);
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(t.titulo || ' ' || coalesce(t.descripcion,'') || ' ' || coalesce(c.nombre,'') || ' ' || coalesce(e.numero,'')) LIKE f_norm($${params.length})`); }
  if (Q.ocultar_completadas_antiguas === 'true') w.push(`(t.estado <> 'completada' OR t.completada_at > now() - interval '14 days')`);
  res.json(await q(`${SELECT} WHERE ${w.join(' AND ')} ORDER BY t.estado, t.orden, t.fecha_limite NULLS LAST, t.id LIMIT 1000`, params));
}));

tareasRouter.get('/:id', ah(async (req, res) => {
  const params: unknown[] = [req.params.id];
  const t = await q1<any>(`${SELECT} WHERE t.id = $1 AND ${visibles(req, params)}`, params);
  if (!t) throw noEncontrado('Tarea');
  const comentarios = await q(`SELECT k.*, u.nombre AS usuario FROM tarea_comentarios k LEFT JOIN usuarios u ON u.id = k.usuario_id WHERE tarea_id = $1 ORDER BY created_at`, [t.id]);
  res.json({ ...t, lista_comentarios: comentarios });
}));

tareasRouter.post('/', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  if (d.expediente_id) {
    await exigirExpediente(req.user!, d.expediente_id);
    d.cliente_id = (await q1<any>('SELECT cliente_id FROM expedientes WHERE id = $1', [d.expediente_id]))!.cliente_id;
  }
  const t = await tx(async (c) => {
    const t = await insertar('tareas', { ...d, responsable_id: d.responsable_id ?? req.user!.id, creado_por: req.user!.id, origen: 'manual',
      completada_at: d.estado === 'completada' ? new Date() : null }, c);
    if (t.expediente_id) await actuacion(c, { expediente_id: t.expediente_id, usuario_id: req.user!.id, tipo: 'tarea', descripcion: `Tarea creada: ${t.titulo}` });
    if (t.responsable_id !== req.user!.id) await notificar(c, t.responsable_id, { titulo: `Nueva tarea asignada: ${t.titulo}`, mensaje: `Asignada por ${req.user!.nombre}`, enlace: '/tareas' });
    return t;
  });
  await auditar(req, 'crear', 'tarea', t.id);
  res.status(201).json(t);
}));

async function cargar(req: any, idT: number) {
  const params: unknown[] = [idT];
  const t = await q1<any>(`SELECT t.* FROM tareas t LEFT JOIN expedientes e ON e.id = t.expediente_id LEFT JOIN usuarios u ON u.id = t.responsable_id
    WHERE t.id = $1 AND ${visibles(req, params)}`, params);
  if (!t) throw noEncontrado('Tarea');
  return t;
}

tareasRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const t = await cargar(req, Number(req.params.id));
  const d = esquema.partial().parse(req.body);
  if (d.expediente_id && d.expediente_id !== t.expediente_id) await exigirExpediente(req.user!, d.expediente_id);
  const extra: Record<string, unknown> = {};
  if (d.estado && d.estado !== t.estado) extra.completada_at = d.estado === 'completada' ? new Date() : null;
  await tx(async (c) => {
    const r = await actualizar<any>('tareas', t.id, { ...d, ...extra }, c);
    if (d.estado && d.estado !== t.estado && t.expediente_id) {
      await actuacion(c, { expediente_id: t.expediente_id, usuario_id: req.user!.id, tipo: 'tarea', descripcion: `Tarea «${t.titulo}»: ${d.estado.replace(/_/g, ' ')}` });
    }
    if (d.estado === 'completada' && t.creado_por && t.creado_por !== req.user!.id) {
      await notificar(c, t.creado_por, { titulo: `Tarea completada: ${t.titulo}`, mensaje: `Por ${req.user!.nombre}`, enlace: '/tareas' });
    }
    if (d.responsable_id && d.responsable_id !== t.responsable_id && d.responsable_id !== req.user!.id) {
      await notificar(c, d.responsable_id, { titulo: `Tarea reasignada: ${r!.despues.titulo}`, enlace: '/tareas' });
    }
  });
  res.json({ ok: true });
}));

/** Movimiento en el tablero Kanban (estado + orden). */
tareasRouter.post('/:id/mover', requiere('escribir'), ah(async (req, res) => {
  const { estado, orden } = z.object({ estado: z.enum(ESTADOS), orden: z.coerce.number().int().default(0) }).parse(req.body);
  const t = await cargar(req, Number(req.params.id));
  await tx(async (c) => {
    await q(`UPDATE tareas SET orden = orden + 1 WHERE estado = $1 AND orden >= $2 AND id <> $3`, [estado, orden, t.id], c);
    await q(`UPDATE tareas SET estado = $2::estado_tarea, orden = $3, completada_at = CASE WHEN $2::text = 'completada' THEN coalesce(completada_at, now()) ELSE NULL END, updated_at = now() WHERE id = $1`, [t.id, estado, orden], c);
    if (estado !== t.estado && t.expediente_id) {
      await actuacion(c, { expediente_id: t.expediente_id, usuario_id: req.user!.id, tipo: 'tarea', descripcion: `Tarea «${t.titulo}»: ${estado.replace(/_/g, ' ')}` });
    }
  });
  res.json({ ok: true });
}));

tareasRouter.delete('/:id', requiere('escribir'), ah(async (req, res) => {
  const t = await cargar(req, Number(req.params.id));
  if (t.creado_por !== req.user!.id && !['admin', 'director', 'responsable'].includes(req.user!.rol)) throw prohibido('Solo quien creó la tarea o un responsable puede eliminarla');
  await q('DELETE FROM tareas WHERE id = $1', [t.id]);
  if (t.expediente_id) await actuacion(pool, { expediente_id: t.expediente_id, usuario_id: req.user!.id, tipo: 'tarea', descripcion: `Tarea eliminada: ${t.titulo}` });
  await auditar(req, 'eliminar', 'tarea', t.id);
  res.json({ ok: true });
}));

tareasRouter.post('/:id/comentarios', requiere('escribir'), ah(async (req, res) => {
  const t = await cargar(req, Number(req.params.id));
  const { texto } = z.object({ texto: txtReq(5000) }).parse(req.body);
  const k = await insertar('tarea_comentarios', { tarea_id: t.id, usuario_id: req.user!.id, texto });
  const otros = [t.responsable_id, t.creado_por].filter((x) => x && x !== req.user!.id);
  for (const uid of new Set(otros)) await notificar(pool, uid, { titulo: `Comentario en «${t.titulo}»`, mensaje: texto.slice(0, 140), enlace: '/tareas' });
  res.status(201).json(k);
}));
