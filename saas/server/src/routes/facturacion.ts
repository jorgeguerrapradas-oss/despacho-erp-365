import { Router } from 'express';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { pool, q, q1, siguiente, tx } from '../db.js';
import { ah, HttpError, invalido, noEncontrado } from '../lib/errores.js';
import { exigirExpediente, filtroDepartamento, requiere } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { sha256 } from '../lib/cifrado.js';
import { actualizar, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { bool, fecha, fechaReq, id, idReq, txt, txtReq } from '../lib/validacion.js';
import { hoyISO, sumarDias } from '../lib/fechas.js';
import { leerConfig } from './maestros.js';
import { pdfFactura } from '../lib/pdf.js';

export const facturacionRouter = Router();
facturacionRouter.use(requiere('ver_facturacion'));

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const linea = z.object({
  concepto_id: id.optional(),
  descripcion: txtReq(500),
  cantidad: z.coerce.number().positive('La cantidad debe ser mayor que cero').max(1e6),
  precio: z.coerce.number().min(-1e8).max(1e8),
  descuento_pct: z.coerce.number().min(0).max(100).default(0),
  iva_pct: z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'Tipo de IVA no válido'),
  es_suplido: bool.optional(),
});
type Linea = z.infer<typeof linea>;

/** Cálculo de totales. Suplidos fuera de la base imponible (art. 78.Tres.3.º LIVA). */
export function calcularTotales(lineas: Linea[], retencionPct: number) {
  let base = 0, suplidos = 0;
  const porTipo = new Map<number, number>();
  for (const l of lineas) {
    const imp = r2(l.cantidad * l.precio * (1 - (l.descuento_pct ?? 0) / 100));
    if (l.es_suplido) { suplidos += imp; continue; }
    base += imp;
    porTipo.set(l.iva_pct, (porTipo.get(l.iva_pct) ?? 0) + imp);
  }
  let cuota = 0;
  for (const [pct, b] of porTipo) cuota += r2(b * pct / 100);
  const retencion = r2(base * retencionPct / 100);
  return { base: r2(base), cuota_iva: r2(cuota), retencion, suplidos: r2(suplidos), total: r2(base + cuota - retencion + suplidos) };
}

async function guardarLineas(c: PoolClient, campo: 'factura_id' | 'presupuesto_id', docId: number, lineas: Linea[]) {
  await q(`DELETE FROM lineas_documento WHERE ${campo} = $1`, [docId], c);
  for (const [i, l] of lineas.entries()) {
    await q(`INSERT INTO lineas_documento(${campo}, concepto_id, descripcion, cantidad, precio, descuento_pct, iva_pct, es_suplido, orden) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [docId, l.concepto_id ?? null, l.descripcion, l.cantidad, l.precio, l.descuento_pct ?? 0, l.es_suplido ? 0 : l.iva_pct, !!l.es_suplido, i], c);
  }
}

const cabecera = z.object({
  cliente_id: idReq,
  expediente_id: id,
  departamento_id: id,
  retencion_pct: z.coerce.number().refine((v) => [0, 1, 2, 7, 15, 19].includes(v), 'Retención no válida (0, 7 o 15 % en actividades profesionales: art. 101.5 LIRPF)').default(0),
  observaciones: txt(3000),
  lineas: z.array(linea).min(1, 'Añada al menos una línea'),
});

async function completarDesdeExpediente(req: any, d: any) {
  if (d.expediente_id) {
    await exigirExpediente(req.user, d.expediente_id);
    const e = await q1<any>('SELECT cliente_id, departamento_id FROM expedientes WHERE id = $1', [d.expediente_id]);
    if (e.cliente_id !== d.cliente_id) throw invalido('El expediente no pertenece al cliente seleccionado');
    d.departamento_id = d.departamento_id ?? e.departamento_id;
  }
}

// ===================== PRESUPUESTOS =====================
facturacionRouter.get('/presupuestos', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [filtroDepartamento(req.user!, 'p.departamento_id', params)];
  for (const k of ['cliente_id', 'expediente_id', 'estado', 'departamento_id']) if (Q[k]) { params.push(Q[k]); w.push(`p.${k} = $${params.length}`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(p.numero || ' ' || c.nombre) LIKE f_norm($${params.length})`); }
  const sql = `SELECT p.*, c.nombre AS cliente, e.numero AS expediente_numero, d.codigo AS departamento_codigo, (p.fecha + p.validez_dias) AS valido_hasta
    FROM presupuestos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN expedientes e ON e.id = p.expediente_id LEFT JOIN departamentos d ON d.id = p.departamento_id`;
  res.json(await paginado(sql, w.join(' AND '), params, orden(Q, { numero: 'p.numero', fecha: 'p.fecha', total: 'p.total', cliente: 'c.nombre' }, 'p.fecha DESC, p.id DESC'), paginacion(Q)));
}));

facturacionRouter.get('/presupuestos/:id', ah(async (req, res) => {
  const p = await q1<any>(`SELECT p.*, c.nombre AS cliente, e.numero AS expediente_numero FROM presupuestos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN expedientes e ON e.id = p.expediente_id WHERE p.id = $1`, [req.params.id]);
  if (!p) throw noEncontrado('Presupuesto');
  res.json({ ...p, lineas: await q('SELECT * FROM lineas_documento WHERE presupuesto_id = $1 ORDER BY orden', [p.id]) });
}));

const esquemaPresupuesto = cabecera.extend({ fecha: fecha.optional(), validez_dias: z.coerce.number().int().min(1).max(365).default(30),
  estado: z.enum(['borrador', 'enviado', 'aceptado', 'rechazado']).default('borrador') });

facturacionRouter.post('/presupuestos', requiere('facturar'), ah(async (req, res) => {
  const d = esquemaPresupuesto.parse(req.body);
  await completarDesdeExpediente(req, d);
  const { lineas, ...cab } = d;
  const p = await tx(async (c) => {
    const anio = (d.fecha ?? hoyISO()).slice(0, 4);
    const n = await siguiente(`presupuesto-${anio}`, c);
    const p = await insertar('presupuestos', { ...cab, fecha: d.fecha ?? hoyISO(), numero: `P${anio}-${String(n).padStart(5, '0')}`, ...calcularTotales(lineas, d.retencion_pct), created_by: req.user!.id }, c);
    await guardarLineas(c, 'presupuesto_id', p.id, lineas);
    await actuacion(c, { cliente_id: d.cliente_id, expediente_id: d.expediente_id, usuario_id: req.user!.id, tipo: 'factura', descripcion: `Presupuesto ${p.numero} creado (${p.total.toFixed(2)} €)` });
    return p;
  });
  await auditar(req, 'crear', 'presupuesto', p.id);
  res.status(201).json({ id: p.id, numero: p.numero });
}));

facturacionRouter.put('/presupuestos/:id', requiere('facturar'), ah(async (req, res) => {
  const p = await q1<any>('SELECT * FROM presupuestos WHERE id = $1', [req.params.id]);
  if (!p) throw noEncontrado('Presupuesto');
  if (p.estado === 'facturado') throw invalido('El presupuesto ya está facturado');
  const d = esquemaPresupuesto.partial().parse(req.body);
  const { lineas, ...cab } = d;
  await tx(async (c) => {
    let tot = {};
    if (lineas) { await guardarLineas(c, 'presupuesto_id', p.id, lineas); tot = calcularTotales(lineas, d.retencion_pct ?? p.retencion_pct); }
    else if (d.retencion_pct !== undefined) {
      const ls = await q<any>('SELECT * FROM lineas_documento WHERE presupuesto_id = $1', [p.id], c);
      tot = calcularTotales(ls, d.retencion_pct);
    }
    await actualizar('presupuestos', p.id, { ...cab, ...tot }, c, false);
  });
  res.json({ ok: true });
}));

facturacionRouter.delete('/presupuestos/:id', requiere('facturar'), ah(async (req, res) => {
  const p = await q1<any>('SELECT * FROM presupuestos WHERE id = $1', [req.params.id]);
  if (!p) throw noEncontrado('Presupuesto');
  if (p.estado === 'facturado') throw invalido('No se puede eliminar un presupuesto facturado');
  await q('DELETE FROM presupuestos WHERE id = $1', [p.id]);
  await auditar(req, 'eliminar', 'presupuesto', p.id);
  res.json({ ok: true });
}));

facturacionRouter.post('/presupuestos/:id/facturar', requiere('facturar'), ah(async (req, res) => {
  const p = await q1<any>('SELECT * FROM presupuestos WHERE id = $1', [req.params.id]);
  if (!p) throw noEncontrado('Presupuesto');
  if (p.estado === 'facturado') throw invalido('El presupuesto ya está facturado');
  const f = await tx(async (c) => {
    const f = await insertar('facturas', { serie: 'F', cliente_id: p.cliente_id, expediente_id: p.expediente_id, departamento_id: p.departamento_id, presupuesto_id: p.id,
      retencion_pct: p.retencion_pct, base: p.base, cuota_iva: p.cuota_iva, retencion: p.retencion, suplidos: p.suplidos, total: p.total, observaciones: p.observaciones, created_by: req.user!.id }, c);
    await q(`INSERT INTO lineas_documento(factura_id, concepto_id, descripcion, cantidad, precio, descuento_pct, iva_pct, es_suplido, orden)
             SELECT $1, concepto_id, descripcion, cantidad, precio, descuento_pct, iva_pct, es_suplido, orden FROM lineas_documento WHERE presupuesto_id = $2`, [f.id, p.id], c);
    await q(`UPDATE presupuestos SET estado = 'facturado' WHERE id = $1`, [p.id], c);
    return f;
  });
  await auditar(req, 'facturar', 'presupuesto', p.id, { factura_id: f.id });
  res.status(201).json({ id: f.id });
}));

// ===================== FACTURAS =====================
const SELECT_F = `SELECT f.*, c.nombre AS cliente, c.codigo AS cliente_codigo, c.nif AS cliente_nif, e.numero AS expediente_numero,
    d.codigo AS departamento_codigo, d.color AS departamento_color, r.numero_completo AS rectificada_numero, (f.total - f.cobrado) AS pendiente
  FROM facturas f JOIN clientes c ON c.id = f.cliente_id LEFT JOIN expedientes e ON e.id = f.expediente_id
  LEFT JOIN departamentos d ON d.id = f.departamento_id LEFT JOIN facturas r ON r.id = f.rectifica_id`;

facturacionRouter.get('/facturas', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [filtroDepartamento(req.user!, 'f.departamento_id', params)];
  for (const k of ['cliente_id', 'expediente_id', 'departamento_id', 'serie']) if (Q[k]) { params.push(Q[k]); w.push(`f.${k} = $${params.length}`); }
  if (Q.estado) { params.push(Q.estado.split(',')); w.push(`f.estado = ANY($${params.length})`); }
  if (Q.pendientes === 'true') w.push(`f.estado IN ('emitida','cobro_parcial','impagada')`);
  if (Q.desde) { params.push(Q.desde); w.push(`f.fecha_emision >= $${params.length}`); }
  if (Q.hasta) { params.push(Q.hasta); w.push(`f.fecha_emision <= $${params.length}`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(coalesce(f.numero_completo,'borrador') || ' ' || c.nombre || ' ' || coalesce(c.nif,'')) LIKE f_norm($${params.length})`); }
  const r = await paginado(SELECT_F, w.join(' AND '), params, orden(Q, { numero: 'f.numero_completo', fecha: 'f.fecha_emision', total: 'f.total', cliente: 'c.nombre', vencimiento: 'f.fecha_vencimiento' }, `f.estado = 'borrador' DESC, f.fecha_emision DESC NULLS FIRST, f.id DESC`), paginacion(Q));
  const tot = await q1(`SELECT coalesce(sum(f.base),0) AS base, coalesce(sum(f.cuota_iva),0) AS iva, coalesce(sum(f.total),0) AS total, coalesce(sum(f.total - f.cobrado),0) AS pendiente
    FROM facturas f JOIN clientes c ON c.id = f.cliente_id WHERE ${w.join(' AND ')} AND f.estado <> 'borrador'`, params);
  res.json({ ...r, totales: tot });
}));

facturacionRouter.get('/facturas/:id', ah(async (req, res) => {
  const f = await q1<any>(`${SELECT_F} WHERE f.id = $1`, [req.params.id]);
  if (!f) throw noEncontrado('Factura');
  const [lineas, cobros] = await Promise.all([
    q('SELECT * FROM lineas_documento WHERE factura_id = $1 ORDER BY orden', [f.id]),
    q('SELECT k.*, u.nombre AS usuario FROM cobros k LEFT JOIN usuarios u ON u.id = k.usuario_id WHERE factura_id = $1 ORDER BY fecha', [f.id]),
  ]);
  res.json({ ...f, lineas, cobros });
}));

const esquemaFactura = cabecera.extend({ fecha_operacion: fecha.optional(), forma_pago: txt(100) });

facturacionRouter.post('/facturas', requiere('facturar'), ah(async (req, res) => {
  const d = esquemaFactura.parse(req.body);
  await completarDesdeExpediente(req, d);
  const { lineas, ...cab } = d;
  const f = await tx(async (c) => {
    const f = await insertar('facturas', { ...cab, serie: 'F', ...calcularTotales(lineas, d.retencion_pct), created_by: req.user!.id }, c);
    await guardarLineas(c, 'factura_id', f.id, lineas);
    return f;
  });
  await auditar(req, 'crear', 'factura', f.id, { estado: 'borrador' });
  res.status(201).json({ id: f.id });
}));

facturacionRouter.put('/facturas/:id', requiere('facturar'), ah(async (req, res) => {
  const f = await q1<any>('SELECT * FROM facturas WHERE id = $1', [req.params.id]);
  if (!f) throw noEncontrado('Factura');
  if (f.estado !== 'borrador') {
    // Solo se permiten datos no fiscales tras la emisión
    const extra = Object.keys(req.body ?? {}).filter((k) => !['observaciones', 'forma_pago'].includes(k));
    if (extra.length) throw invalido('Una factura emitida no puede modificarse; emita una factura rectificativa (art. 15 RD 1619/2012)');
    const d = z.object({ observaciones: txt(3000), forma_pago: txt(100) }).partial().parse(req.body);
    await actualizar('facturas', f.id, d);
    return res.json({ ok: true });
  }
  const d = esquemaFactura.partial().parse(req.body);
  if (d.cliente_id || d.expediente_id) await completarDesdeExpediente(req, { ...f, ...d });
  const { lineas, ...cab } = d;
  await tx(async (c) => {
    const ls = lineas ?? await q<any>('SELECT * FROM lineas_documento WHERE factura_id = $1', [f.id], c);
    if (lineas) await guardarLineas(c, 'factura_id', f.id, lineas);
    await actualizar('facturas', f.id, { ...cab, ...calcularTotales(ls, d.retencion_pct ?? f.retencion_pct) }, c);
  });
  res.json({ ok: true });
}));

facturacionRouter.delete('/facturas/:id', requiere('facturar'), ah(async (req, res) => {
  const f = await q1<any>('SELECT * FROM facturas WHERE id = $1', [req.params.id]);
  if (!f) throw noEncontrado('Factura');
  if (f.estado !== 'borrador') throw new HttpError(409, 'Las facturas emitidas no pueden eliminarse: la numeración debe ser correlativa (art. 6.1.a RD 1619/2012). Emita una rectificativa.');
  await tx(async (c) => {
    if (f.presupuesto_id) await q(`UPDATE presupuestos SET estado = 'aceptado' WHERE id = $1`, [f.presupuesto_id], c);
    await q('DELETE FROM facturas WHERE id = $1', [f.id], c);
  });
  await auditar(req, 'eliminar', 'factura', f.id, { estado: 'borrador' });
  res.json({ ok: true });
}));

/**
 * Emisión: asigna número correlativo por serie y año, fecha de expedición, instantánea del destinatario
 * y huella encadenada del registro (preparación para SIF/VERI*FACTU, RD 1007/2023).
 */
async function emitir(c: PoolClient, facturaId: number, fechaEmision: string | null, usuarioId: number) {
  const f = await q1<any>('SELECT * FROM facturas WHERE id = $1 FOR UPDATE', [facturaId], c);
  if (!f) throw noEncontrado('Factura');
  if (f.estado !== 'borrador') throw invalido('La factura ya está emitida');
  const cli = await q1<any>('SELECT * FROM clientes WHERE id = $1', [f.cliente_id], c);
  const faltan: string[] = [];
  if (!cli.nif && cli.tipo !== 'particular') faltan.push('NIF del cliente');
  if (!cli.direccion) faltan.push('domicilio del cliente');
  if (faltan.length) throw invalido(`Faltan datos obligatorios del destinatario (art. 6.1 RD 1619/2012): ${faltan.join(', ')}`);
  const emisor = await leerConfig<any>('despacho', null);
  if (!emisor?.nif || !emisor?.nombre) throw invalido('Configure los datos del despacho (nombre, NIF y domicilio) antes de emitir facturas');
  const fechaE = fechaEmision ?? hoyISO();
  const anio = fechaE.slice(0, 4);
  const serie = f.tipo === 'rectificativa' ? 'R' : (emisor.serie_facturas ?? 'F');
  // Orden cronológico dentro de la serie
  const ultima = await q1<any>(`SELECT fecha_emision, huella FROM facturas WHERE serie = $1 AND numero IS NOT NULL ORDER BY fecha_emision DESC, numero DESC LIMIT 1`, [serie], c);
  if (ultima && ultima.fecha_emision > fechaE) throw invalido(`La fecha de expedición no puede ser anterior a la de la última factura de la serie (${ultima.fecha_emision.split('-').reverse().join('/')})`);
  const n = await siguiente(`factura-${serie}-${anio}`, c);
  const numeroCompleto = `${serie}${anio}-${String(n).padStart(5, '0')}`;
  const huellaAnterior = (await q1<any>(`SELECT huella FROM facturas WHERE huella IS NOT NULL ORDER BY registro_generado_at DESC LIMIT 1`, [], c))?.huella ?? null;
  const huella = sha256([emisor.nif, numeroCompleto, fechaE, f.tipo, f.cuota_iva.toFixed(2), f.total.toFixed(2), huellaAnterior ?? ''].join('|'));
  const dias = Number(emisor.dias_vencimiento_factura ?? 30);
  await q(`UPDATE facturas SET serie = $2, numero = $3, numero_completo = $4, fecha_emision = $5, fecha_operacion = coalesce(fecha_operacion, $5),
      fecha_vencimiento = $6, estado = 'emitida', huella = $7, huella_anterior = $8, registro_generado_at = now(), cliente_snapshot = $9, updated_at = now() WHERE id = $1`,
    [f.id, serie, n, numeroCompleto, fechaE, sumarDias(fechaE, dias), huella, huellaAnterior,
      JSON.stringify({ nombre: cli.nombre, nif: cli.nif, direccion: cli.direccion, codigo_postal: cli.codigo_postal, localidad: cli.localidad, provincia: cli.provincia })], c);
  await actuacion(c, { cliente_id: f.cliente_id, expediente_id: f.expediente_id, usuario_id: usuarioId, tipo: 'factura', descripcion: `Factura ${numeroCompleto} emitida (${f.total.toFixed(2)} €)`, datos: { factura_id: f.id } });
  return numeroCompleto;
}

facturacionRouter.post('/facturas/:id/emitir', requiere('facturar'), ah(async (req, res) => {
  const { fecha_emision } = z.object({ fecha_emision: fecha.optional() }).parse(req.body ?? {});
  const numero = await tx((c) => emitir(c, Number(req.params.id), fecha_emision ?? null, req.user!.id));
  await auditar(req, 'emitir', 'factura', req.params.id, { numero });
  res.json({ numero });
}));

/** Factura rectificativa por anulación total (art. 15 RD 1619/2012; serie específica, art. 6.1.a). */
facturacionRouter.post('/facturas/:id/rectificar', requiere('facturar'), ah(async (req, res) => {
  const { motivo } = z.object({ motivo: txtReq(500) }).parse(req.body);
  const r = await tx(async (c) => {
    const f = await q1<any>('SELECT * FROM facturas WHERE id = $1 FOR UPDATE', [req.params.id], c);
    if (!f) throw noEncontrado('Factura');
    if (f.estado === 'borrador') throw invalido('Un borrador se modifica o elimina directamente');
    if (f.estado === 'rectificada' || f.tipo === 'rectificativa') throw invalido('La factura ya está rectificada o es rectificativa');
    const nueva = await insertar('facturas', { serie: 'R', tipo: 'rectificativa', rectifica_id: f.id, motivo_rectificacion: motivo, cliente_id: f.cliente_id,
      expediente_id: f.expediente_id, departamento_id: f.departamento_id, retencion_pct: f.retencion_pct, base: -f.base, cuota_iva: -f.cuota_iva,
      retencion: -f.retencion, suplidos: -f.suplidos, total: -f.total, fecha_operacion: f.fecha_operacion, created_by: req.user!.id }, c);
    await q(`INSERT INTO lineas_documento(factura_id, concepto_id, descripcion, cantidad, precio, descuento_pct, iva_pct, es_suplido, orden)
             SELECT $1, concepto_id, descripcion, cantidad, -precio, descuento_pct, iva_pct, es_suplido, orden FROM lineas_documento WHERE factura_id = $2`, [nueva.id, f.id], c);
    const numero = await emitir(c, nueva.id, null, req.user!.id);
    await q(`UPDATE facturas SET estado = 'cobrada', cobrado = total WHERE id = $1`, [nueva.id], c);
    await q(`UPDATE facturas SET estado = 'rectificada', updated_at = now() WHERE id = $1`, [f.id], c);
    return { id: nueva.id, numero };
  });
  await auditar(req, 'rectificar', 'factura', req.params.id, r);
  res.status(201).json(r);
}));

async function recalcularCobro(c: PoolClient, facturaId: number) {
  const f = await q1<any>(`UPDATE facturas SET cobrado = coalesce((SELECT sum(importe) FROM cobros WHERE factura_id = $1),0), updated_at = now() WHERE id = $1 RETURNING *`, [facturaId], c);
  if (f.estado === 'rectificada' || f.estado === 'borrador') return f;
  const pendiente = r2(f.total - f.cobrado);
  const estado = pendiente <= 0.005 ? 'cobrada' : f.cobrado > 0 ? (f.fecha_vencimiento < hoyISO() ? 'impagada' : 'cobro_parcial') : (f.fecha_vencimiento < hoyISO() ? 'impagada' : 'emitida');
  await q('UPDATE facturas SET estado = $2 WHERE id = $1', [facturaId, estado], c);
  return f;
}

facturacionRouter.post('/facturas/:id/cobros', requiere('facturar'), ah(async (req, res) => {
  const d = z.object({ fecha: fechaReq, importe: z.coerce.number().positive('Importe no válido'), medio: z.enum(['transferencia', 'domiciliacion', 'tarjeta', 'efectivo', 'bizum', 'cheque', 'otro']), referencia: txt(200) }).parse(req.body);
  const f = await q1<any>('SELECT * FROM facturas WHERE id = $1', [req.params.id]);
  if (!f) throw noEncontrado('Factura');
  if (!['emitida', 'cobro_parcial', 'impagada'].includes(f.estado)) throw invalido('Solo se registran cobros en facturas emitidas pendientes');
  if (d.importe > r2(f.total - f.cobrado) + 0.005) throw invalido(`El importe supera lo pendiente (${(f.total - f.cobrado).toFixed(2)} €)`);
  // Límite de pagos en efectivo: 1.000 € con profesionales (art. 7 Ley 7/2012, redacción Ley 11/2021)
  if (d.medio === 'efectivo' && f.total >= 1000) throw invalido('No pueden pagarse en efectivo operaciones de importe igual o superior a 1.000 € con empresarios o profesionales (art. 7 Ley 7/2012)');
  await tx(async (c) => {
    await insertar('cobros', { ...d, factura_id: f.id, usuario_id: req.user!.id }, c);
    await recalcularCobro(c, f.id);
    await actuacion(c, { cliente_id: f.cliente_id, expediente_id: f.expediente_id, usuario_id: req.user!.id, tipo: 'factura', descripcion: `Cobro de ${d.importe.toFixed(2)} € en factura ${f.numero_completo}` });
  });
  await auditar(req, 'crear', 'cobro', f.id, { importe: d.importe });
  res.status(201).json({ ok: true });
}));

facturacionRouter.delete('/cobros/:id', requiere('facturar'), ah(async (req, res) => {
  const k = await q1<any>('SELECT * FROM cobros WHERE id = $1', [req.params.id]);
  if (!k) throw noEncontrado('Cobro');
  await tx(async (c) => { await q('DELETE FROM cobros WHERE id = $1', [k.id], c); await recalcularCobro(c, k.factura_id); });
  await auditar(req, 'eliminar', 'cobro', k.id, { factura_id: k.factura_id, importe: k.importe });
  res.json({ ok: true });
}));

facturacionRouter.get('/facturas/:id/pdf', ah(async (req, res) => {
  const f = await q1<any>(`${SELECT_F} WHERE f.id = $1`, [req.params.id]);
  if (!f) throw noEncontrado('Factura');
  const cli = await q1<any>('SELECT nombre, nif, direccion, codigo_postal, localidad, provincia FROM clientes WHERE id = $1', [f.cliente_id]);
  if (!f.cliente_snapshot) f.cliente_snapshot = cli;
  const lineas = await q('SELECT * FROM lineas_documento WHERE factura_id = $1 ORDER BY orden', [f.id]);
  const emisor = await leerConfig<any>('despacho', {});
  await auditar(req, 'exportar', 'factura', f.id, { formato: 'pdf' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${f.numero_completo ?? `borrador-${f.id}`}.pdf"`);
  pdfFactura(res, f, lineas, emisor);
}));

// ===================== GASTOS =====================
const esquemaGasto = z.object({
  fecha: fechaReq, proveedor: txtReq(200), nif_proveedor: txt(20), numero_factura: txt(60), concepto: txtReq(300), categoria: txt(80),
  departamento_id: id, expediente_id: id, base: z.coerce.number(), iva_pct: z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'Tipo de IVA no válido'),
  pagado: bool.default(true), documento_id: id,
});
facturacionRouter.get('/gastos', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = [filtroDepartamento(req.user!, 'g.departamento_id', params)];
  for (const k of ['departamento_id', 'categoria', 'expediente_id']) if (Q[k]) { params.push(Q[k]); w.push(`g.${k} = $${params.length}`); }
  if (Q.desde) { params.push(Q.desde); w.push(`g.fecha >= $${params.length}`); }
  if (Q.hasta) { params.push(Q.hasta); w.push(`g.fecha <= $${params.length}`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(g.proveedor || ' ' || g.concepto) LIKE f_norm($${params.length})`); }
  const r = await paginado(`SELECT g.*, d.codigo AS departamento_codigo, e.numero AS expediente_numero FROM gastos g LEFT JOIN departamentos d ON d.id = g.departamento_id LEFT JOIN expedientes e ON e.id = g.expediente_id`,
    w.join(' AND '), params, orden(Q, { fecha: 'g.fecha', total: 'g.total', proveedor: 'g.proveedor' }, 'g.fecha DESC'), paginacion(Q));
  const tot = await q1(`SELECT coalesce(sum(base),0) AS base, coalesce(sum(cuota_iva),0) AS iva, coalesce(sum(total),0) AS total FROM gastos g WHERE ${w.join(' AND ')}`, params);
  res.json({ ...r, totales: tot });
}));
const calcGasto = (d: any) => ({ ...d, cuota_iva: r2(d.base * d.iva_pct / 100), total: r2(d.base * (1 + d.iva_pct / 100)) });
facturacionRouter.post('/gastos', requiere('facturar'), ah(async (req, res) => {
  const g = await insertar('gastos', { ...calcGasto(esquemaGasto.parse(req.body)), created_by: req.user!.id });
  await auditar(req, 'crear', 'gasto', g.id);
  res.status(201).json(g);
}));
facturacionRouter.put('/gastos/:id', requiere('facturar'), ah(async (req, res) => {
  const r = await actualizar('gastos', Number(req.params.id), calcGasto(esquemaGasto.parse(req.body)), undefined, false);
  if (!r) throw noEncontrado('Gasto');
  await auditar(req, 'modificar', 'gasto', req.params.id);
  res.json({ ok: true });
}));
facturacionRouter.delete('/gastos/:id', requiere('facturar'), ah(async (req, res) => {
  await q('DELETE FROM gastos WHERE id = $1', [req.params.id]);
  await auditar(req, 'eliminar', 'gasto', req.params.id);
  res.json({ ok: true });
}));

// ===================== RESUMEN ECONÓMICO =====================
facturacionRouter.get('/resumen', ah(async (req, res) => {
  const anio = Number(req.query.anio) || new Date().getFullYear();
  const [mensual, porDepartamento, porCliente, kpis] = await Promise.all([
    q(`SELECT m AS mes, coalesce((SELECT sum(base) FROM facturas WHERE estado <> 'borrador' AND extract(year FROM fecha_emision) = $1 AND extract(month FROM fecha_emision) = m),0) AS ingresos,
        coalesce((SELECT sum(base) FROM gastos WHERE extract(year FROM fecha) = $1 AND extract(month FROM fecha) = m),0) AS gastos,
        coalesce((SELECT sum(importe) FROM cobros WHERE extract(year FROM fecha) = $1 AND extract(month FROM fecha) = m),0) AS cobros
      FROM generate_series(1,12) m ORDER BY m`, [anio]),
    q(`SELECT d.codigo, d.nombre, d.color, coalesce(sum(f.base),0) AS ingresos, count(f.id)::int AS facturas FROM departamentos d
      LEFT JOIN facturas f ON f.departamento_id = d.id AND f.estado <> 'borrador' AND extract(year FROM f.fecha_emision) = $1 GROUP BY d.id ORDER BY d.id`, [anio]),
    q(`SELECT c.id, c.nombre, c.codigo, sum(f.base) AS ingresos, sum(f.total - f.cobrado) AS pendiente FROM facturas f JOIN clientes c ON c.id = f.cliente_id
      WHERE f.estado <> 'borrador' AND extract(year FROM f.fecha_emision) = $1 GROUP BY c.id ORDER BY ingresos DESC LIMIT 10`, [anio]),
    q1(`SELECT coalesce(sum(base) FILTER (WHERE extract(year FROM fecha_emision) = $1),0) AS facturado_anio,
        coalesce(sum(total - cobrado) FILTER (WHERE estado IN ('emitida','cobro_parcial','impagada')),0) AS pendiente_cobro,
        coalesce(sum(total - cobrado) FILTER (WHERE estado = 'impagada'),0) AS impagado,
        count(*) FILTER (WHERE estado = 'borrador')::int AS borradores,
        (SELECT coalesce(sum(base),0) FROM gastos WHERE extract(year FROM fecha) = $1) AS gastos_anio
      FROM facturas WHERE estado <> 'borrador' OR estado = 'borrador'`, [anio]),
  ]);
  res.json({ anio, mensual, por_departamento: porDepartamento, por_cliente: porCliente, kpis });
}));
