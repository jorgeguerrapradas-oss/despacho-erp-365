import { Router } from 'express';
import { z } from 'zod';
import { pool, q, q1, tx } from '../db.js';
import { ah, invalido, noEncontrado } from '../lib/errores.js';
import { filtroExpedientes, requiere } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { actualizar, insertar } from '../lib/sql.js';
import { bool, fecha, fechaReq, id, idReq, num, txt, txtReq } from '../lib/validacion.js';
import { ajustarAHabil } from '../lib/fechas.js';
import { festivos } from './maestros.js';
import { generarObligacionesPeriodicas } from '../lib/automatizaciones.js';

export const fiscalRouter = Router();

// ---------------------------------------------------------------------------
// Plazos por defecto (configurables después en el calendario fiscal).
// Trimestrales: 1-20 abril, julio y octubre; 4T hasta el 30 de enero (art. 71.4 RD 1624/1992 RIVA;
// arts. 108 y 110 RD 439/2007 RIRPF). Mensuales: hasta el 20 del mes siguiente (diciembre: 30 de enero).
// Si el último día es inhábil se traslada al primer día hábil siguiente.
// ---------------------------------------------------------------------------
type Plazo = { periodo: string; mes: number; dia: number; anioMas: number };
const TRIMESTRAL: Plazo[] = [
  { periodo: '1T', mes: 4, dia: 20, anioMas: 0 }, { periodo: '2T', mes: 7, dia: 20, anioMas: 0 },
  { periodo: '3T', mes: 10, dia: 20, anioMas: 0 }, { periodo: '4T', mes: 1, dia: 30, anioMas: 1 },
];
const MENSUAL: Plazo[] = Array.from({ length: 12 }, (_, i) => ({ periodo: String(i + 1).padStart(2, '0'), mes: i === 11 ? 1 : i + 2, dia: i === 11 ? 30 : 20, anioMas: i === 11 ? 1 : 0 }));
const ANUALES: Record<string, Plazo[]> = {
  '390': [{ periodo: '0A', mes: 1, dia: 30, anioMas: 1 }],
  '190': [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }],
  '180': [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }],
  '347': [{ periodo: '0A', mes: 2, dia: 28, anioMas: 1 }],
  '100': [{ periodo: '0A', mes: 6, dia: 30, anioMas: 1 }],
  '200': [{ periodo: '0A', mes: 7, dia: 25, anioMas: 1 }],
  '202': [{ periodo: '1P', mes: 4, dia: 20, anioMas: 0 }, { periodo: '2P', mes: 10, dia: 20, anioMas: 0 }, { periodo: '3P', mes: 12, dia: 20, anioMas: 0 }],
};
function plazosPorDefecto(modelo: string, periodicidad: string): Plazo[] {
  if (ANUALES[modelo]) return ANUALES[modelo];
  if (periodicidad === 'mensual') return MENSUAL;
  if (periodicidad === 'trimestral') return TRIMESTRAL;
  return [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }];
}

// ---------- Catálogo de obligaciones ----------
const esquemaOblig = z.object({
  modelo: txtReq(10), nombre: txtReq(200), periodicidad: z.enum(['mensual', 'trimestral', 'anual']), base_legal: txt(500), activo: bool.optional(),
});
fiscalRouter.get('/obligaciones', ah(async (_req, res) => {
  res.json(await q(`SELECT o.*, (SELECT count(*)::int FROM cliente_obligaciones co WHERE co.obligacion_id = o.id AND co.activo) AS clientes FROM obligaciones_fiscales o ORDER BY o.modelo`));
}));
fiscalRouter.post('/obligaciones', requiere('configurar'), ah(async (req, res) => {
  const r = await insertar('obligaciones_fiscales', esquemaOblig.parse(req.body));
  await auditar(req, 'crear', 'obligacion_fiscal', r.id);
  res.status(201).json(r);
}));
fiscalRouter.put('/obligaciones/:id', requiere('configurar'), ah(async (req, res) => {
  const r = await actualizar('obligaciones_fiscales', Number(req.params.id), esquemaOblig.partial().parse(req.body), undefined, false);
  if (!r) throw noEncontrado('Obligación');
  res.json(r.despues);
}));

// ---------- Calendario fiscal configurable ----------
fiscalRouter.get('/calendario', ah(async (req, res) => {
  const ejercicio = Number(req.query.ejercicio) || new Date().getFullYear();
  res.json(await q(`SELECT k.*, o.modelo, o.nombre, o.periodicidad,
      (SELECT count(*)::int FROM presentaciones_fiscales p WHERE p.calendario_id = k.id) AS presentaciones,
      (SELECT count(*)::int FROM presentaciones_fiscales p WHERE p.calendario_id = k.id AND p.estado IN ('presentada','no_procede')) AS presentadas
    FROM calendario_fiscal k JOIN obligaciones_fiscales o ON o.id = k.obligacion_id WHERE k.ejercicio = $1 ORDER BY k.fecha_limite, o.modelo`, [ejercicio]));
}));

fiscalRouter.post('/calendario/generar', requiere('configurar'), ah(async (req, res) => {
  const { ejercicio } = z.object({ ejercicio: z.coerce.number().int().min(2000).max(2100) }).parse(req.body);
  const fest = await festivos();
  const obls = await q<any>('SELECT * FROM obligaciones_fiscales WHERE activo');
  let n = 0;
  for (const o of obls) {
    for (const p of plazosPorDefecto(o.modelo, o.periodicidad)) {
      const anio = ejercicio + p.anioMas;
      const ultimo = new Date(Date.UTC(anio, p.mes, 0)).getUTCDate();
      const base = `${anio}-${String(p.mes).padStart(2, '0')}-${String(Math.min(p.dia, ultimo)).padStart(2, '0')}`;
      const r = await q(`INSERT INTO calendario_fiscal(obligacion_id, ejercicio, periodo, fecha_inicio, fecha_limite) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (obligacion_id, ejercicio, periodo) DO NOTHING RETURNING id`, [o.id, ejercicio, p.periodo, `${base.slice(0, 8)}01`, ajustarAHabil(base, fest)]);
      n += r.length;
    }
  }
  await auditar(req, 'generar', 'calendario_fiscal', ejercicio, { creados: n });
  res.json({ creados: n });
}));

const esquemaCal = z.object({ obligacion_id: idReq, ejercicio: z.coerce.number().int(), periodo: txtReq(10), fecha_inicio: fecha, fecha_limite: fechaReq, observaciones: txt(500) });
fiscalRouter.post('/calendario', requiere('configurar'), ah(async (req, res) => {
  res.status(201).json(await insertar('calendario_fiscal', esquemaCal.parse(req.body)));
}));
fiscalRouter.put('/calendario/:id', requiere('configurar'), ah(async (req, res) => {
  const d = esquemaCal.partial().parse(req.body);
  await tx(async (c) => {
    const r = await actualizar<any>('calendario_fiscal', Number(req.params.id), d, c, false);
    if (!r) throw noEncontrado('Periodo');
    if (d.fecha_limite) {
      await q(`UPDATE vencimientos SET fecha = $2 WHERE origen_clave = $1`, [`fiscal:${r.despues.id}`, d.fecha_limite], c);
      await q(`UPDATE expedientes e SET fecha_limite = $2, updated_at = now() FROM presentaciones_fiscales p
               WHERE p.calendario_id = $1 AND e.id = p.expediente_id AND e.estado NOT IN ('finalizado','archivado')`, [r.despues.id, d.fecha_limite], c);
      await q(`UPDATE vencimientos v SET fecha = $2 FROM presentaciones_fiscales p WHERE p.calendario_id = $1 AND v.origen_clave = 'exp:' || p.expediente_id`, [r.despues.id, d.fecha_limite], c);
    }
  });
  await auditar(req, 'modificar', 'calendario_fiscal', req.params.id, d);
  res.json({ ok: true });
}));
fiscalRouter.delete('/calendario/:id', requiere('configurar'), ah(async (req, res) => {
  const usado = await q1('SELECT 1 FROM presentaciones_fiscales WHERE calendario_id = $1 LIMIT 1', [req.params.id]);
  if (usado) throw invalido('El periodo tiene presentaciones generadas y no puede eliminarse');
  await q('DELETE FROM calendario_fiscal WHERE id = $1', [req.params.id]);
  await q(`DELETE FROM vencimientos WHERE origen_clave = $1`, [`fiscal:${req.params.id}`]);
  res.json({ ok: true });
}));

// ---------- Obligaciones asignadas a cada cliente ----------
fiscalRouter.get('/cliente-obligaciones', ah(async (req, res) => {
  const params: unknown[] = [];
  const w = ['TRUE'];
  if (req.query.cliente_id) { params.push(req.query.cliente_id); w.push(`co.cliente_id = $${params.length}`); }
  if (req.query.obligacion_id) { params.push(req.query.obligacion_id); w.push(`co.obligacion_id = $${params.length}`); }
  res.json(await q(`SELECT co.*, o.modelo, o.nombre, o.periodicidad, c.nombre AS cliente, c.codigo AS cliente_codigo, u.nombre AS responsable
    FROM cliente_obligaciones co JOIN obligaciones_fiscales o ON o.id = co.obligacion_id JOIN clientes c ON c.id = co.cliente_id
    LEFT JOIN usuarios u ON u.id = co.responsable_id WHERE ${w.join(' AND ')} ORDER BY c.nombre, o.modelo`, params));
}));
const esquemaCO = z.object({ cliente_id: idReq, obligacion_id: idReq, responsable_id: id, activo: bool.default(true), desde: fecha, observaciones: txt(500) });
fiscalRouter.post('/cliente-obligaciones', requiere('escribir'), ah(async (req, res) => {
  const d = esquemaCO.parse(req.body);
  const r = await insertar('cliente_obligaciones', d);
  await actuacion(pool, { cliente_id: d.cliente_id, usuario_id: req.user!.id, tipo: 'fiscal', descripcion: `Obligación fiscal asignada (modelo ${(await q1<any>('SELECT modelo FROM obligaciones_fiscales WHERE id=$1', [d.obligacion_id]))?.modelo})` });
  await auditar(req, 'crear', 'cliente_obligacion', r.id);
  res.status(201).json(r);
}));
fiscalRouter.put('/cliente-obligaciones/:id', requiere('escribir'), ah(async (req, res) => {
  const r = await actualizar('cliente_obligaciones', Number(req.params.id), esquemaCO.partial().omit({ cliente_id: true, obligacion_id: true }).parse(req.body), undefined, false);
  if (!r) throw noEncontrado('Obligación del cliente');
  res.json({ ok: true });
}));
fiscalRouter.delete('/cliente-obligaciones/:id', requiere('eliminar'), ah(async (req, res) => {
  const usado = await q1('SELECT 1 FROM presentaciones_fiscales WHERE cliente_obligacion_id = $1 LIMIT 1', [req.params.id]);
  if (usado) { await q('UPDATE cliente_obligaciones SET activo = false WHERE id = $1', [req.params.id]); return res.json({ ok: true, desactivado: true }); }
  await q('DELETE FROM cliente_obligaciones WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Control de presentaciones: recibida → revisada → presentada ----------
fiscalRouter.get('/presentaciones', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [`(p.expediente_id IS NULL OR ${filtroExpedientes(req.user!, 'e', params)})`];
  if (Q.ejercicio) { params.push(Q.ejercicio); w.push(`k.ejercicio = $${params.length}`); }
  if (Q.periodo) { params.push(Q.periodo); w.push(`k.periodo = $${params.length}`); }
  if (Q.modelo) { params.push(Q.modelo); w.push(`o.modelo = $${params.length}`); }
  if (Q.estado) { params.push(Q.estado); w.push(`p.estado = $${params.length}`); }
  if (Q.cliente_id) { params.push(Q.cliente_id); w.push(`co.cliente_id = $${params.length}`); }
  if (Q.responsable_id) { params.push(Q.responsable_id); w.push(`co.responsable_id = $${params.length}`); }
  if (Q.calendario_id) { params.push(Q.calendario_id); w.push(`p.calendario_id = $${params.length}`); }
  res.json(await q(`SELECT p.*, k.ejercicio, k.periodo, k.fecha_limite, o.modelo, o.nombre AS obligacion, c.id AS cliente_id, c.nombre AS cliente, c.codigo AS cliente_codigo,
      u.nombre AS responsable, e.numero AS expediente_numero, (k.fecha_limite - current_date)::int AS dias_restantes,
      (SELECT count(*)::int FROM documentos_requeridos r WHERE r.expediente_id = p.expediente_id AND r.estado IN ('pendiente','solicitado')) AS docs_pendientes
    FROM presentaciones_fiscales p JOIN cliente_obligaciones co ON co.id = p.cliente_obligacion_id JOIN calendario_fiscal k ON k.id = p.calendario_id
    JOIN obligaciones_fiscales o ON o.id = co.obligacion_id JOIN clientes c ON c.id = co.cliente_id LEFT JOIN usuarios u ON u.id = co.responsable_id
    LEFT JOIN expedientes e ON e.id = p.expediente_id WHERE ${w.join(' AND ')} ORDER BY k.fecha_limite, o.modelo, c.nombre LIMIT 2000`, params));
}));

const ORDEN_ESTADOS = ['pendiente_documentacion', 'documentacion_recibida', 'revisada', 'presentada'];
fiscalRouter.put('/presentaciones/:id', requiere('escribir'), ah(async (req, res) => {
  const d = z.object({
    estado: z.enum(['pendiente_documentacion', 'documentacion_recibida', 'revisada', 'presentada', 'no_procede']).optional(),
    fecha_recepcion: fecha.optional(), fecha_revision: fecha.optional(), fecha_presentacion: fecha.optional(),
    resultado: z.preprocess((v) => (v === '' ? null : v), z.enum(['ingresar', 'devolver', 'compensar', 'cero', 'domiciliado', 'aplazado']).nullable()).optional(),
    importe: num.optional(), csv_justificante: txt(100).optional(), observaciones: txt(2000).optional(),
  }).parse(req.body);
  const p = await q1<any>(`SELECT p.*, o.modelo, k.periodo, k.ejercicio FROM presentaciones_fiscales p JOIN cliente_obligaciones co ON co.id = p.cliente_obligacion_id
    JOIN obligaciones_fiscales o ON o.id = co.obligacion_id JOIN calendario_fiscal k ON k.id = p.calendario_id WHERE p.id = $1`, [req.params.id]);
  if (!p) throw noEncontrado('Presentación');
  const hoy = new Date().toISOString().slice(0, 10);
  if (d.estado) {
    const i = ORDEN_ESTADOS.indexOf(d.estado);
    if (i >= 1 && !d.fecha_recepcion && !p.fecha_recepcion) d.fecha_recepcion = hoy;
    if (i >= 2 && !d.fecha_revision && !p.fecha_revision) d.fecha_revision = hoy;
    if (i >= 3 && !d.fecha_presentacion && !p.fecha_presentacion) d.fecha_presentacion = hoy;
  }
  await tx(async (c) => {
    await actualizar('presentaciones_fiscales', p.id, d, c, false);
    if (d.estado && d.estado !== p.estado && p.expediente_id) {
      const mapa: Record<string, string> = { pendiente_documentacion: 'pendiente_documentacion', documentacion_recibida: 'en_preparacion', revisada: 'en_preparacion', presentada: 'finalizado', no_procede: 'finalizado' };
      const e = await q1<any>('SELECT estado FROM expedientes WHERE id = $1', [p.expediente_id], c);
      await q(`UPDATE expedientes SET estado = $2::estado_expediente, fecha_presentacion = coalesce($3, fecha_presentacion), numero_registro = coalesce($4, numero_registro),
        fecha_finalizacion = CASE WHEN $2::text = 'finalizado' THEN coalesce(fecha_finalizacion, current_date) ELSE fecha_finalizacion END, updated_at = now() WHERE id = $1`,
        [p.expediente_id, mapa[d.estado], d.fecha_presentacion ?? null, d.csv_justificante ?? null], c);
      if (mapa[d.estado] !== e.estado) {
        await actuacion(c, { expediente_id: p.expediente_id, usuario_id: req.user!.id, tipo: 'cambio_estado', descripcion: `Modelo ${p.modelo} ${p.periodo}/${p.ejercicio}: ${d.estado.replace(/_/g, ' ')}`, datos: { de: e.estado, a: mapa[d.estado] } });
      }
      if (['presentada', 'no_procede'].includes(d.estado)) await q(`UPDATE vencimientos SET completado = true WHERE expediente_id = $1`, [p.expediente_id], c);
    }
  });
  await auditar(req, 'modificar', 'presentacion_fiscal', p.id, d);
  res.json({ ok: true });
}));

/** Genera ya las presentaciones (y expedientes recurrentes) de un periodo del calendario. */
fiscalRouter.post('/presentaciones/generar', requiere('escribir'), ah(async (req, res) => {
  const { calendario_id } = z.object({ calendario_id: idReq }).parse(req.body);
  const n = await generarObligacionesPeriodicas(0, req.user!.id, [calendario_id]);
  await auditar(req, 'generar', 'presentaciones_fiscales', calendario_id, { creadas: n });
  res.json({ creadas: n });
}));

fiscalRouter.get('/resumen', ah(async (_req, res) => {
  res.json(await q(`SELECT k.id AS calendario_id, o.modelo, k.periodo, k.ejercicio, k.fecha_limite, (k.fecha_limite - current_date)::int AS dias,
      count(p.*)::int AS total, count(*) FILTER (WHERE p.estado = 'pendiente_documentacion')::int AS pendientes,
      count(*) FILTER (WHERE p.estado = 'documentacion_recibida')::int AS recibidas, count(*) FILTER (WHERE p.estado = 'revisada')::int AS revisadas,
      count(*) FILTER (WHERE p.estado IN ('presentada','no_procede'))::int AS presentadas
    FROM calendario_fiscal k JOIN obligaciones_fiscales o ON o.id = k.obligacion_id LEFT JOIN presentaciones_fiscales p ON p.calendario_id = k.id
    WHERE k.fecha_limite BETWEEN current_date - 15 AND current_date + 60 GROUP BY k.id, o.modelo ORDER BY k.fecha_limite, o.modelo`));
}));
