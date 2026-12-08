import { Router } from 'express';
import { q, q1 } from '../db.js';
import { ah } from '../lib/errores.js';
import { filtroDepartamento, filtroExpedientes, tiene } from '../lib/auth.js';

export const dashboardRouter = Router();

dashboardRouter.get('/', ah(async (req, res) => {
  const u = req.user!;
  const p: unknown[] = [];
  const f = filtroExpedientes(u, 'e', p);
  const dep = req.query.departamento_id ? Number(req.query.departamento_id) : null;
  let fd = 'TRUE';
  if (dep) { p.push(dep); fd = `e.departamento_id = $${p.length}`; }
  const W = `${f} AND ${fd}`;
  const kpis = await q1<any>(`SELECT
      (SELECT count(*)::int FROM clientes WHERE estado = 'activo') AS clientes_activos,
      (SELECT count(*)::int FROM clientes WHERE fecha_alta >= date_trunc('month', current_date)) AS clientes_nuevos_mes,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.estado NOT IN ('finalizado','archivado','resuelto')) AS expedientes_abiertos,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.estado IN ('nuevo','pendiente_documentacion','subsanacion')) AS expedientes_pendientes,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.estado IN ('finalizado','resuelto') AND coalesce(e.fecha_finalizacion, e.updated_at::date) >= date_trunc('year', current_date)) AS expedientes_finalizados,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.estado = 'bloqueado') AS expedientes_bloqueados,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.fecha_limite < current_date AND e.estado NOT IN ('finalizado','archivado','resuelto')) AS expedientes_fuera_plazo,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND e.fecha_limite BETWEEN current_date AND current_date + 7 AND e.estado NOT IN ('finalizado','archivado','resuelto')) AS tramites_proximos,
      (SELECT count(*)::int FROM tareas t LEFT JOIN expedientes e ON e.id = t.expediente_id WHERE t.estado <> 'completada' AND (t.expediente_id IS NULL OR ${W}) AND (${['admin', 'director'].includes(u.rol) ? 'TRUE' : `t.responsable_id = ${u.id} OR t.expediente_id IS NOT NULL`})) AS tareas_pendientes,
      (SELECT count(*)::int FROM tareas t WHERE t.estado <> 'completada' AND t.responsable_id = ${u.id}) AS mis_tareas,
      (SELECT count(*)::int FROM documentos_requeridos r JOIN expedientes e ON e.id = r.expediente_id WHERE r.estado IN ('pendiente','solicitado') AND e.estado NOT IN ('finalizado','archivado') AND ${W}) AS documentacion_pendiente,
      (SELECT count(*)::int FROM documentos d WHERE d.es_ultima AND d.fecha_caducidad < current_date) AS documentos_caducados`, p);
  if (tiene(u, 'ver_facturacion')) {
    const pf: unknown[] = [];
    const ff = filtroDepartamento(u, 'departamento_id', pf);
    Object.assign(kpis, await q1(`SELECT count(*)::int AS facturas_pendientes, coalesce(sum(total - cobrado),0) AS importe_pendiente,
      count(*) FILTER (WHERE estado = 'impagada')::int AS facturas_impagadas FROM facturas WHERE estado IN ('emitida','cobro_parcial','impagada') AND ${ff}`, pf));
  }

  const porDepartamento = await q(`SELECT d.id, d.codigo, d.nombre, d.color, count(e.id) FILTER (WHERE e.estado NOT IN ('finalizado','archivado','resuelto'))::int AS abiertos, count(e.id)::int AS total
    FROM departamentos d LEFT JOIN expedientes e ON e.departamento_id = d.id AND ${f} GROUP BY d.id ORDER BY d.id`, p.slice(0, p.length - (dep ? 1 : 0)));
  const porEstado = await q(`SELECT e.estado, count(*)::int AS total FROM expedientes e WHERE ${W} AND e.estado <> 'archivado' GROUP BY e.estado`, p);
  const evolucion = await q(`SELECT to_char(m, 'YYYY-MM') AS mes,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND date_trunc('month', e.fecha_apertura) = m) AS abiertos,
      (SELECT count(*)::int FROM expedientes e WHERE ${W} AND date_trunc('month', e.fecha_finalizacion) = m) AS cerrados,
      (SELECT count(*)::int FROM clientes c WHERE date_trunc('month', c.fecha_alta) = m) AS clientes_nuevos
    FROM generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') m ORDER BY m`, p);
  const ingresos = tiene(u, 'ver_facturacion') ? await q(`SELECT to_char(m, 'YYYY-MM') AS mes,
      coalesce((SELECT sum(base) FROM facturas WHERE estado <> 'borrador' AND date_trunc('month', fecha_emision) = m),0) AS facturado,
      coalesce((SELECT sum(importe) FROM cobros WHERE date_trunc('month', fecha) = m),0) AS cobrado
    FROM generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') m ORDER BY m`) : [];
  const carga = await q(`SELECT u.id, u.nombre, d.color,
      (SELECT count(*)::int FROM expedientes e WHERE e.responsable_id = u.id AND e.estado NOT IN ('finalizado','archivado','resuelto') ${dep ? 'AND e.departamento_id = $1' : ''}) AS expedientes,
      (SELECT count(*)::int FROM tareas t WHERE t.responsable_id = u.id AND t.estado <> 'completada') AS tareas
    FROM usuarios u LEFT JOIN departamentos d ON d.id = u.departamento_id WHERE u.activo AND u.rol <> 'consulta' ORDER BY expedientes DESC, u.nombre LIMIT 15`, dep ? [dep] : []);
  // Vencimientos críticos y próximos (destacados)
  const pv: unknown[] = [];
  const fv = filtroExpedientes(u, 'e', pv);
  const vencimientos = await q(`SELECT v.id, v.titulo, v.tipo, v.fecha, v.critico, v.expediente_id, v.cliente_id, d.codigo AS departamento_codigo, d.color AS departamento_color,
      (v.fecha - current_date)::int AS dias
    FROM vencimientos v LEFT JOIN expedientes e ON e.id = v.expediente_id LEFT JOIN departamentos d ON d.id = v.departamento_id
    WHERE NOT v.completado AND v.fecha <= current_date + 15 AND (v.expediente_id IS NULL OR ${fv}) ${dep ? `AND v.departamento_id = ${dep}` : ''}
    ORDER BY v.fecha, v.critico DESC LIMIT 25`, pv);
  const pa: unknown[] = [];
  const fa = filtroExpedientes(u, 'e', pa);
  const actividad = await q(`SELECT a.id, a.tipo, a.descripcion, a.fecha, a.expediente_id, a.cliente_id, us.nombre AS usuario, e.numero AS expediente_numero, c.nombre AS cliente
    FROM actuaciones a LEFT JOIN expedientes e ON e.id = a.expediente_id LEFT JOIN clientes c ON c.id = a.cliente_id LEFT JOIN usuarios us ON us.id = a.usuario_id
    WHERE (a.expediente_id IS NULL OR ${fa}) ${dep ? `AND e.departamento_id = ${dep}` : ''} ORDER BY a.fecha DESC LIMIT 20`, pa);
  res.json({ kpis, por_departamento: porDepartamento, por_estado: porEstado, evolucion, ingresos, carga, vencimientos, actividad });
}));
