import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { ah, HttpError, noEncontrado } from '../lib/errores.js';
import { filtroExpedientes, requiere } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { actualizar, cambios, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { fecha, id, txt, txtReq, validarBastidor, validarMatricula } from '../lib/validacion.js';

export const vehiculosRouter = Router();

const esquema = z.object({
  matricula: z.string().trim().transform((s) => s.toUpperCase().replace(/[\s-]/g, '')).refine(validarMatricula, 'Matrícula no válida'),
  marca: txt(80),
  modelo: txt(120),
  bastidor: z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim().toUpperCase()) : v),
    z.string().nullable().optional().refine((v) => v == null || validarBastidor(v), 'El bastidor (VIN) debe tener 17 caracteres, sin I, O ni Q')),
  fecha_primera_matriculacion: fecha,
  tipo_vehiculo: txt(60),
  cliente_id: id,
  titular_actual: txt(200),
  titular_anterior: txt(200),
  fecha_itv: fecha,
  distintivo_ambiental: z.preprocess((v) => (v === '' ? null : v), z.enum(['0', 'ECO', 'C', 'B', 'SIN']).nullable().optional()),
  observaciones: txt(5000),
});

vehiculosRouter.get('/', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = ['TRUE'];
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(v.matricula || ' ' || coalesce(v.marca,'') || ' ' || coalesce(v.modelo,'') || ' ' || coalesce(v.bastidor,'') || ' ' || coalesce(c.nombre,'') || ' ' || coalesce(v.titular_actual,'')) LIKE f_norm($${params.length})`); }
  if (Q.cliente_id) { params.push(Q.cliente_id); w.push(`v.cliente_id = $${params.length}`); }
  if (Q.itv_dias) { params.push(Number(Q.itv_dias)); w.push(`v.fecha_itv <= current_date + $${params.length}::int`); }
  const sql = `SELECT v.*, c.nombre AS cliente, c.codigo AS cliente_codigo,
      (SELECT count(*)::int FROM expedientes e WHERE e.vehiculo_id = v.id) AS expedientes
    FROM vehiculos v LEFT JOIN clientes c ON c.id = v.cliente_id`;
  res.json(await paginado(sql, w.join(' AND '), params, orden(Q, { matricula: 'v.matricula', marca: 'v.marca', itv: 'v.fecha_itv', cliente: 'c.nombre' }, 'v.matricula ASC'), paginacion(Q, 50)));
}));

vehiculosRouter.get('/:id', ah(async (req, res) => {
  const v = await q1<any>(`SELECT v.*, c.nombre AS cliente, c.codigo AS cliente_codigo FROM vehiculos v LEFT JOIN clientes c ON c.id = v.cliente_id WHERE v.id = $1`, [req.params.id]);
  if (!v) throw noEncontrado('Vehículo');
  const params: unknown[] = [v.id];
  const f = filtroExpedientes(req.user!, 'e', params);
  const expedientes = await q(`SELECT e.id, e.numero, e.asunto, e.estado, e.fecha_apertura, e.fecha_finalizacion, t.nombre AS tipo_tramite, c.nombre AS cliente
    FROM expedientes e LEFT JOIN tipos_tramite t ON t.id = e.tipo_tramite_id JOIN clientes c ON c.id = e.cliente_id WHERE e.vehiculo_id = $1 AND ${f} ORDER BY e.fecha_apertura DESC`, params);
  res.json({ ...v, expedientes });
}));

vehiculosRouter.post('/', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  if (d.cliente_id && !d.titular_actual) d.titular_actual = (await q1<any>('SELECT nombre FROM clientes WHERE id = $1', [d.cliente_id]))?.nombre ?? null;
  const v = await tx(async (c) => {
    const v = await insertar('vehiculos', d, c);
    if (v.cliente_id) await actuacion(c, { cliente_id: v.cliente_id, usuario_id: req.user!.id, tipo: 'trafico', descripcion: `Vehículo registrado: ${v.matricula}` });
    return v;
  });
  await auditar(req, 'crear', 'vehiculo', v.id);
  res.status(201).json({ id: v.id });
}));

vehiculosRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.partial().parse(req.body);
  await tx(async (c) => {
    const r = await actualizar<any>('vehiculos', Number(req.params.id), d, c);
    if (!r) throw noEncontrado('Vehículo');
    const ch = cambios(r.antes, r.despues, ['matricula', 'cliente_id', 'titular_actual', 'titular_anterior', 'fecha_itv', 'distintivo_ambiental']);
    if (ch.length && r.despues.cliente_id) await actuacion(c, { cliente_id: r.despues.cliente_id, usuario_id: req.user!.id, tipo: 'trafico', descripcion: `Vehículo ${r.despues.matricula}: ${ch.map((x) => x.campo.replace(/_/g, ' ')).join(', ')} modificado`, datos: ch });
    if (d.fecha_itv !== undefined && r.antes.fecha_itv !== r.despues.fecha_itv) {
      await q(`UPDATE vencimientos SET completado = true WHERE vehiculo_id = $1 AND origen = 'itv' AND fecha <> $2`, [r.despues.id, r.despues.fecha_itv], c);
    }
  });
  await auditar(req, 'modificar', 'vehiculo', req.params.id);
  res.json({ ok: true });
}));

vehiculosRouter.delete('/:id', requiere('eliminar'), ah(async (req, res) => {
  const rel = await q1<any>(`SELECT (SELECT count(*) FROM expedientes WHERE vehiculo_id = $1)::int AS e, (SELECT count(*) FROM documentos WHERE vehiculo_id = $1)::int AS d`, [req.params.id]);
  if (rel.e || rel.d) throw new HttpError(409, 'El vehículo tiene expedientes o documentos asociados y no puede eliminarse.');
  await q('DELETE FROM vehiculos WHERE id = $1', [req.params.id]);
  await auditar(req, 'eliminar', 'vehiculo', req.params.id);
  res.json({ ok: true });
}));
