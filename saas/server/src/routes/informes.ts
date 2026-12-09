import { Router } from 'express';
import ExcelJS from 'exceljs';
import { q } from '../db.js';
import { ah, invalido } from '../lib/errores.js';
import { filtroExpedientes, requiere } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { pdfInforme } from '../lib/pdf.js';
import { fFecha } from '../lib/formato.js';

export const informesRouter = Router();
informesRouter.use(requiere('informes'));

type Col = { clave: string; titulo: string; tipo?: 'eur' | 'fecha' | 'num' | 'dec' | 'texto' };
interface Informe { titulo: string; descripcion: string; columnas: Col[]; grafico?: { x: string; y: string[] }; sql: (f: string, w: string) => string }

/**
 * Cada informe recibe: f = filtro de visibilidad de expedientes (alias e), w = filtros de fechas/departamento.
 * Parámetros: $1 desde, $2 hasta.
 */
const INFORMES: Record<string, Informe> = {
  expedientes_departamento: {
    titulo: 'Expedientes por departamento', descripcion: 'Expedientes abiertos en el periodo, por departamento y situación.',
    columnas: [{ clave: 'departamento', titulo: 'Departamento' }, { clave: 'total', titulo: 'Total', tipo: 'num' }, { clave: 'abiertos', titulo: 'Abiertos', tipo: 'num' },
      { clave: 'finalizados', titulo: 'Finalizados', tipo: 'num' }, { clave: 'fuera_plazo', titulo: 'Fuera de plazo', tipo: 'num' }, { clave: 'honorarios', titulo: 'Honorarios', tipo: 'eur' }],
    grafico: { x: 'departamento', y: ['abiertos', 'finalizados'] },
    sql: (f, w) => `SELECT d.nombre AS departamento, count(e.id)::int AS total,
        count(*) FILTER (WHERE e.estado NOT IN ('finalizado','archivado','resuelto'))::int AS abiertos,
        count(*) FILTER (WHERE e.estado IN ('finalizado','archivado','resuelto'))::int AS finalizados,
        count(*) FILTER (WHERE e.fecha_limite < coalesce(e.fecha_finalizacion, current_date))::int AS fuera_plazo,
        coalesce(sum(e.honorarios),0) AS honorarios
      FROM expedientes e JOIN departamentos d ON d.id = e.departamento_id WHERE ${f} AND ${w} GROUP BY d.id ORDER BY d.id`,
  },
  expedientes_empleado: {
    titulo: 'Expedientes por empleado', descripcion: 'Carga y resultado por responsable.',
    columnas: [{ clave: 'empleado', titulo: 'Empleado' }, { clave: 'departamento', titulo: 'Departamento' }, { clave: 'total', titulo: 'Total', tipo: 'num' },
      { clave: 'abiertos', titulo: 'Abiertos', tipo: 'num' }, { clave: 'finalizados', titulo: 'Finalizados', tipo: 'num' }, { clave: 'fuera_plazo', titulo: 'Fuera de plazo', tipo: 'num' },
      { clave: 'dias_medios', titulo: 'Días medios resolución', tipo: 'dec' }],
    grafico: { x: 'empleado', y: ['abiertos', 'finalizados'] },
    sql: (f, w) => `SELECT coalesce(u.nombre, 'Sin asignar') AS empleado, d.nombre AS departamento, count(e.id)::int AS total,
        count(*) FILTER (WHERE e.estado NOT IN ('finalizado','archivado','resuelto'))::int AS abiertos,
        count(*) FILTER (WHERE e.estado IN ('finalizado','archivado','resuelto'))::int AS finalizados,
        count(*) FILTER (WHERE e.fecha_limite < coalesce(e.fecha_finalizacion, current_date))::int AS fuera_plazo,
        round(avg(e.fecha_finalizacion - e.fecha_apertura) FILTER (WHERE e.fecha_finalizacion IS NOT NULL), 1) AS dias_medios
      FROM expedientes e LEFT JOIN usuarios u ON u.id = e.responsable_id LEFT JOIN departamentos d ON d.id = u.departamento_id
      WHERE ${f} AND ${w} GROUP BY u.id, u.nombre, d.nombre ORDER BY total DESC`,
  },
  expedientes_cliente: {
    titulo: 'Expedientes por cliente', descripcion: 'Volumen de expedientes y honorarios por cliente.',
    columnas: [{ clave: 'codigo', titulo: 'Código' }, { clave: 'cliente', titulo: 'Cliente' }, { clave: 'total', titulo: 'Total', tipo: 'num' },
      { clave: 'abiertos', titulo: 'Abiertos', tipo: 'num' }, { clave: 'departamentos', titulo: 'Departamentos' }, { clave: 'honorarios', titulo: 'Honorarios', tipo: 'eur' }],
    sql: (f, w) => `SELECT c.codigo, c.nombre AS cliente, count(e.id)::int AS total,
        count(*) FILTER (WHERE e.estado NOT IN ('finalizado','archivado','resuelto'))::int AS abiertos,
        string_agg(DISTINCT d.codigo, ', ') AS departamentos, coalesce(sum(e.honorarios),0) AS honorarios
      FROM expedientes e JOIN clientes c ON c.id = e.cliente_id JOIN departamentos d ON d.id = e.departamento_id
      WHERE ${f} AND ${w} GROUP BY c.id ORDER BY total DESC LIMIT 500`,
  },
  abiertos_cerrados: {
    titulo: 'Expedientes abiertos y cerrados', descripcion: 'Aperturas y cierres por mes.',
    columnas: [{ clave: 'mes', titulo: 'Mes' }, { clave: 'abiertos', titulo: 'Abiertos', tipo: 'num' }, { clave: 'cerrados', titulo: 'Cerrados', tipo: 'num' }, { clave: 'saldo', titulo: 'Saldo', tipo: 'num' }],
    grafico: { x: 'mes', y: ['abiertos', 'cerrados'] },
    sql: (f) => `SELECT to_char(m, 'MM/YYYY') AS mes,
        (SELECT count(*)::int FROM expedientes e WHERE ${f} AND date_trunc('month', e.fecha_apertura) = m) AS abiertos,
        (SELECT count(*)::int FROM expedientes e WHERE ${f} AND date_trunc('month', e.fecha_finalizacion) = m) AS cerrados,
        (SELECT count(*)::int FROM expedientes e WHERE ${f} AND date_trunc('month', e.fecha_apertura) = m) - (SELECT count(*)::int FROM expedientes e WHERE ${f} AND date_trunc('month', e.fecha_finalizacion) = m) AS saldo
      FROM generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month') m ORDER BY m`,
  },
  tiempo_resolucion: {
    titulo: 'Tiempo medio de resolución', descripcion: 'Días entre apertura y finalización, por departamento y tipo de trámite.',
    columnas: [{ clave: 'departamento', titulo: 'Departamento' }, { clave: 'tramite', titulo: 'Tipo de trámite' }, { clave: 'finalizados', titulo: 'Finalizados', tipo: 'num' },
      { clave: 'dias_medios', titulo: 'Días medios', tipo: 'dec' }, { clave: 'dias_min', titulo: 'Mínimo', tipo: 'num' }, { clave: 'dias_max', titulo: 'Máximo', tipo: 'num' }],
    sql: (f, w) => `SELECT d.nombre AS departamento, coalesce(t.nombre, 'Sin tipo') AS tramite, count(*)::int AS finalizados,
        round(avg(e.fecha_finalizacion - e.fecha_apertura), 1) AS dias_medios, min(e.fecha_finalizacion - e.fecha_apertura) AS dias_min, max(e.fecha_finalizacion - e.fecha_apertura) AS dias_max
      FROM expedientes e JOIN departamentos d ON d.id = e.departamento_id LEFT JOIN tipos_tramite t ON t.id = e.tipo_tramite_id
      WHERE ${f} AND ${w} AND e.fecha_finalizacion IS NOT NULL GROUP BY d.id, d.nombre, t.nombre ORDER BY d.nombre, dias_medios DESC`,
  },
  fuera_plazo: {
    titulo: 'Expedientes fuera de plazo', descripcion: 'Expedientes con fecha límite superada sin finalizar, o finalizados después de su fecha límite.',
    columnas: [{ clave: 'numero', titulo: 'Expediente' }, { clave: 'cliente', titulo: 'Cliente' }, { clave: 'asunto', titulo: 'Asunto' }, { clave: 'responsable', titulo: 'Responsable' },
      { clave: 'fecha_limite', titulo: 'Fecha límite', tipo: 'fecha' }, { clave: 'dias_retraso', titulo: 'Días de retraso', tipo: 'num' }, { clave: 'estado', titulo: 'Estado' }],
    sql: (f, w) => `SELECT e.numero, c.nombre AS cliente, e.asunto, u.nombre AS responsable, e.fecha_limite, (coalesce(e.fecha_finalizacion, current_date) - e.fecha_limite)::int AS dias_retraso, e.estado
      FROM expedientes e JOIN clientes c ON c.id = e.cliente_id LEFT JOIN usuarios u ON u.id = e.responsable_id
      WHERE ${f} AND ${w} AND e.fecha_limite < coalesce(e.fecha_finalizacion, current_date) ORDER BY dias_retraso DESC`,
  },
  tareas_pendientes: {
    titulo: 'Tareas pendientes', descripcion: 'Tareas no completadas por responsable.',
    columnas: [{ clave: 'responsable', titulo: 'Responsable' }, { clave: 'pendientes', titulo: 'Pendientes', tipo: 'num' }, { clave: 'en_curso', titulo: 'En curso', tipo: 'num' },
      { clave: 'vencidas', titulo: 'Vencidas', tipo: 'num' }, { clave: 'urgentes', titulo: 'Urgentes', tipo: 'num' }],
    grafico: { x: 'responsable', y: ['pendientes', 'en_curso', 'vencidas'] },
    sql: (f) => `SELECT coalesce(u.nombre, 'Sin asignar') AS responsable,
        count(*) FILTER (WHERE t.estado = 'pendiente')::int AS pendientes, count(*) FILTER (WHERE t.estado IN ('en_curso','en_revision'))::int AS en_curso,
        count(*) FILTER (WHERE t.fecha_limite < current_date)::int AS vencidas, count(*) FILTER (WHERE t.prioridad = 'urgente')::int AS urgentes
      FROM tareas t LEFT JOIN usuarios u ON u.id = t.responsable_id LEFT JOIN expedientes e ON e.id = t.expediente_id
      WHERE t.estado <> 'completada' AND (t.expediente_id IS NULL OR ${f}) AND ($1::date IS NOT NULL OR $2::date IS NOT NULL OR TRUE) GROUP BY u.id, u.nombre ORDER BY vencidas DESC, pendientes DESC`,
  },
  rentabilidad_cliente: {
    titulo: 'Rentabilidad por cliente', descripcion: 'Base facturada menos costes de expedientes y gastos imputados, en el periodo.',
    columnas: [{ clave: 'cliente', titulo: 'Cliente' }, { clave: 'facturado', titulo: 'Facturado (base)', tipo: 'eur' }, { clave: 'costes', titulo: 'Costes expedientes', tipo: 'eur' },
      { clave: 'gastos', titulo: 'Gastos imputados', tipo: 'eur' }, { clave: 'margen', titulo: 'Margen', tipo: 'eur' }, { clave: 'margen_pct', titulo: 'Margen %', tipo: 'dec' }, { clave: 'pendiente', titulo: 'Pendiente de cobro', tipo: 'eur' }],
    grafico: { x: 'cliente', y: ['facturado', 'margen'] },
    sql: () => `WITH f AS (SELECT cliente_id, sum(base) AS facturado, sum(total - cobrado) FILTER (WHERE estado IN ('emitida','cobro_parcial','impagada')) AS pendiente
          FROM facturas WHERE estado <> 'borrador' AND fecha_emision BETWEEN $1 AND $2 GROUP BY cliente_id),
        k AS (SELECT cliente_id, sum(coste) AS costes FROM expedientes WHERE fecha_apertura BETWEEN $1 AND $2 GROUP BY cliente_id),
        g AS (SELECT e.cliente_id, sum(g.base) AS gastos FROM gastos g JOIN expedientes e ON e.id = g.expediente_id WHERE g.fecha BETWEEN $1 AND $2 GROUP BY e.cliente_id)
      SELECT c.nombre AS cliente, coalesce(f.facturado,0) AS facturado, coalesce(k.costes,0) AS costes, coalesce(g.gastos,0) AS gastos,
        coalesce(f.facturado,0) - coalesce(k.costes,0) - coalesce(g.gastos,0) AS margen,
        CASE WHEN coalesce(f.facturado,0) > 0 THEN round(100 * (coalesce(f.facturado,0) - coalesce(k.costes,0) - coalesce(g.gastos,0)) / f.facturado, 1) END AS margen_pct,
        coalesce(f.pendiente,0) AS pendiente
      FROM clientes c LEFT JOIN f ON f.cliente_id = c.id LEFT JOIN k ON k.cliente_id = c.id LEFT JOIN g ON g.cliente_id = c.id
      WHERE f.facturado IS NOT NULL OR k.costes IS NOT NULL OR g.gastos IS NOT NULL ORDER BY margen DESC`,
  },
  facturacion_departamento: {
    titulo: 'Facturación por departamento', descripcion: 'Facturas emitidas en el periodo por departamento.',
    columnas: [{ clave: 'departamento', titulo: 'Departamento' }, { clave: 'facturas', titulo: 'Facturas', tipo: 'num' }, { clave: 'base', titulo: 'Base imponible', tipo: 'eur' },
      { clave: 'iva', titulo: 'IVA', tipo: 'eur' }, { clave: 'retenciones', titulo: 'Retenciones', tipo: 'eur' }, { clave: 'total', titulo: 'Total', tipo: 'eur' }, { clave: 'cobrado', titulo: 'Cobrado', tipo: 'eur' }],
    grafico: { x: 'departamento', y: ['base', 'cobrado'] },
    sql: () => `SELECT coalesce(d.nombre, 'Sin departamento') AS departamento, count(f.id)::int AS facturas, coalesce(sum(f.base),0) AS base, coalesce(sum(f.cuota_iva),0) AS iva,
        coalesce(sum(f.retencion),0) AS retenciones, coalesce(sum(f.total),0) AS total, coalesce(sum(f.cobrado),0) AS cobrado
      FROM facturas f LEFT JOIN departamentos d ON d.id = f.departamento_id WHERE f.estado <> 'borrador' AND f.fecha_emision BETWEEN $1 AND $2
      GROUP BY d.id, d.nombre ORDER BY d.id NULLS LAST`,
  },
  evolucion_actividad: {
    titulo: 'Evolución de la actividad', descripcion: 'Expedientes, actuaciones, comunicaciones y documentos por mes.',
    columnas: [{ clave: 'mes', titulo: 'Mes' }, { clave: 'expedientes', titulo: 'Expedientes nuevos', tipo: 'num' }, { clave: 'actuaciones', titulo: 'Actuaciones', tipo: 'num' },
      { clave: 'comunicaciones', titulo: 'Comunicaciones', tipo: 'num' }, { clave: 'documentos', titulo: 'Documentos', tipo: 'num' }, { clave: 'tareas_completadas', titulo: 'Tareas completadas', tipo: 'num' }],
    grafico: { x: 'mes', y: ['expedientes', 'comunicaciones', 'documentos'] },
    sql: (f) => `SELECT to_char(m, 'MM/YYYY') AS mes,
        (SELECT count(*)::int FROM expedientes e WHERE ${f} AND date_trunc('month', e.fecha_apertura) = m) AS expedientes,
        (SELECT count(*)::int FROM actuaciones a WHERE date_trunc('month', a.fecha) = m) AS actuaciones,
        (SELECT count(*)::int FROM comunicaciones x WHERE date_trunc('month', x.fecha) = m) AS comunicaciones,
        (SELECT count(*)::int FROM documentos x WHERE date_trunc('month', x.created_at) = m) AS documentos,
        (SELECT count(*)::int FROM tareas x WHERE date_trunc('month', x.completada_at) = m) AS tareas_completadas
      FROM generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month') m ORDER BY m`,
  },
};

informesRouter.get('/', (_req, res) => {
  res.json(Object.entries(INFORMES).map(([id, i]) => ({ id, titulo: i.titulo, descripcion: i.descripcion })));
});

async function ejecutar(req: any) {
  const inf = INFORMES[req.params.id];
  if (!inf) throw invalido('Informe no encontrado');
  const anio = new Date().getFullYear();
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde) ? req.query.desde : `${anio}-01-01`;
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta) ? req.query.hasta : `${anio}-12-31`;
  if (desde > hasta) throw invalido('La fecha inicial es posterior a la final');
  const params: unknown[] = [desde, hasta];
  const f = filtroExpedientes(req.user, 'e', params);
  const w = ['e.fecha_apertura BETWEEN $1 AND $2'];
  if (req.query.departamento_id) { params.push(Number(req.query.departamento_id)); w.push(`e.departamento_id = $${params.length}`); }
  const sql = inf.sql(f, w.join(' AND '));
  // Solo se pasan los parámetros que la consulta utiliza
  const max = Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  const filas = await q(sql, params.slice(0, max));
  return { id: req.params.id, ...inf, sql: undefined, desde, hasta, filas };
}

informesRouter.get('/:id', ah(async (req, res) => { res.json(await ejecutar(req)); }));

informesRouter.get('/:id/exportar', ah(async (req, res) => {
  const r = await ejecutar(req);
  const formato = req.query.formato === 'pdf' ? 'pdf' : 'xlsx';
  const nombre = `${r.id}_${r.desde}_${r.hasta}`;
  await auditar(req, 'exportar', 'informe', r.id, { formato, desde: r.desde, hasta: r.hasta });
  const subtitulo = `Periodo: ${fFecha(r.desde)} – ${fFecha(r.hasta)}`;
  if (formato === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}.pdf"`);
    return pdfInforme(res, r.titulo, subtitulo, r.columnas, r.filas);
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Despacho SaaS';
  const ws = wb.addWorksheet(r.titulo.slice(0, 31));
  ws.addRow([r.titulo]).font = { bold: true, size: 14 };
  ws.addRow([subtitulo]);
  ws.addRow([]);
  const cab = ws.addRow(r.columnas.map((c) => c.titulo));
  cab.font = { bold: true }; cab.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }; });
  for (const f of r.filas as any[]) {
    ws.addRow(r.columnas.map((c) => {
      const v = f[c.clave];
      if (c.tipo === 'fecha' && v) { const [y, m, d] = String(v).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
      if (['eur', 'num', 'dec'].includes(c.tipo ?? '') && v != null) return Number(v);
      return v ?? '';
    }));
  }
  r.columnas.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(12, c.titulo.length + 4, c.clave === 'asunto' || c.clave === 'cliente' ? 36 : 0);
    if (c.tipo === 'eur') col.numFmt = '#,##0.00 "€"';
    if (c.tipo === 'fecha') col.numFmt = 'dd/mm/yyyy';
    if (c.tipo === 'dec') col.numFmt = '#,##0.0';
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));
