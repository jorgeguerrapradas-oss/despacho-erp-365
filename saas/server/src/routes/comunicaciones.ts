import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { ah, noEncontrado, prohibido } from '../lib/errores.js';
import { exigirExpediente, filtroExpedientes, requiere } from '../lib/auth.js';
import { actuacion, auditar, notificar } from '../lib/auditoria.js';
import { actualizar, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { id, idReq, txt, txtReq } from '../lib/validacion.js';

export const comunicacionesRouter = Router();

const TIPOS = ['llamada', 'email', 'reunion', 'mensaje', 'solicitud_documentacion', 'aviso', 'notificacion_administracion'] as const;
const esquema = z.object({
  cliente_id: idReq,
  expediente_id: id,
  tipo: z.enum(TIPOS),
  direccion: z.enum(['entrante', 'saliente', 'interna']).default('saliente'),
  asunto: txtReq(300),
  contenido: txt(20000),
  fecha: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.string().datetime({ local: true, offset: true }).optional()),
});

comunicacionesRouter.get('/', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [`(m.expediente_id IS NULL OR ${filtroExpedientes(req.user!, 'e', params)})`];
  for (const k of ['cliente_id', 'expediente_id', 'tipo', 'direccion', 'usuario_id']) if (Q[k]) { params.push(Q[k]); w.push(`m.${k} = $${params.length}`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(m.asunto || ' ' || coalesce(m.contenido,'') || ' ' || c.nombre) LIKE f_norm($${params.length})`); }
  if (Q.desde) { params.push(Q.desde); w.push(`m.fecha >= $${params.length}`); }
  if (Q.hasta) { params.push(Q.hasta); w.push(`m.fecha < ($${params.length}::date + 1)`); }
  const sql = `SELECT m.*, c.nombre AS cliente, c.codigo AS cliente_codigo, e.numero AS expediente_numero, u.nombre AS usuario
    FROM comunicaciones m JOIN clientes c ON c.id = m.cliente_id LEFT JOIN expedientes e ON e.id = m.expediente_id LEFT JOIN usuarios u ON u.id = m.usuario_id`;
  res.json(await paginado(sql, w.join(' AND '), params, orden(Q, { fecha: 'm.fecha', cliente: 'c.nombre', tipo: 'm.tipo' }, 'm.fecha DESC'), paginacion(Q)));
}));

comunicacionesRouter.post('/', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  let exp: any = null;
  if (d.expediente_id) {
    await exigirExpediente(req.user!, d.expediente_id);
    exp = await q1<any>('SELECT * FROM expedientes WHERE id = $1', [d.expediente_id]);
    d.cliente_id = exp.cliente_id;
  }
  const m = await tx(async (c) => {
    const m = await insertar('comunicaciones', { ...d, fecha: d.fecha ?? new Date().toISOString(), usuario_id: req.user!.id }, c);
    await actuacion(c, { expediente_id: d.expediente_id, cliente_id: d.cliente_id, usuario_id: req.user!.id, tipo: 'comunicacion',
      descripcion: `${d.tipo.replace(/_/g, ' ')} (${d.direccion}): ${d.asunto}`, datos: { comunicacion_id: m.id } });
    // Automatización: aviso al responsable al registrar una notificación de la Administración
    if (d.tipo === 'notificacion_administracion' && exp) {
      await q(`UPDATE expedientes SET fecha_notificacion = coalesce($2::date, current_date), updated_at = now() WHERE id = $1`, [exp.id, d.fecha?.slice(0, 10) ?? null], c);
      const dest = new Set<number>([exp.responsable_id, ...(await q<any>('SELECT usuario_id FROM expediente_colaboradores WHERE expediente_id = $1', [exp.id], c)).map((x) => x.usuario_id)].filter(Boolean));
      for (const uid of dest) {
        await notificar(c, uid, { tipo: 'critico', titulo: `Notificación recibida en ${exp.numero}`, mensaje: d.asunto, enlace: `/expedientes/${exp.id}` });
      }
    }
    return m;
  });
  await auditar(req, 'crear', 'comunicacion', m.id);
  res.status(201).json(m);
}));

comunicacionesRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const m = await q1<any>('SELECT * FROM comunicaciones WHERE id = $1', [req.params.id]);
  if (!m) throw noEncontrado('Comunicación');
  if (m.expediente_id) await exigirExpediente(req.user!, m.expediente_id);
  if (m.usuario_id !== req.user!.id && !['admin', 'director', 'responsable'].includes(req.user!.rol)) throw prohibido('Solo quien la registró o un responsable puede modificarla');
  const d = esquema.partial().omit({ cliente_id: true }).parse(req.body);
  await actualizar('comunicaciones', m.id, d, undefined, false);
  await auditar(req, 'modificar', 'comunicacion', m.id);
  res.json({ ok: true });
}));

comunicacionesRouter.delete('/:id', requiere('eliminar'), ah(async (req, res) => {
  const m = await q1<any>('SELECT * FROM comunicaciones WHERE id = $1', [req.params.id]);
  if (!m) throw noEncontrado('Comunicación');
  if (m.expediente_id) await exigirExpediente(req.user!, m.expediente_id);
  await q('DELETE FROM comunicaciones WHERE id = $1', [m.id]);
  await auditar(req, 'eliminar', 'comunicacion', m.id, { asunto: m.asunto });
  res.json({ ok: true });
}));
