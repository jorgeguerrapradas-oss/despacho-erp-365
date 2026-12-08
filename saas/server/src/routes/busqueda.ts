import { Router } from 'express';
import { q } from '../db.js';
import { ah } from '../lib/errores.js';
import { filtroExpedientes } from '../lib/auth.js';

export const busquedaRouter = Router();

/** Buscador global: clientes, expedientes, documentos, vehículos y trabajadores. */
busquedaRouter.get('/', ah(async (req, res) => {
  const texto = String(req.query.q ?? '').trim();
  if (texto.length < 2) return res.json({ clientes: [], expedientes: [], documentos: [], vehiculos: [], trabajadores: [] });
  const like = `%${texto}%`;
  const pe: unknown[] = [like];
  const fe = filtroExpedientes(req.user!, 'e', pe);
  const pd: unknown[] = [like];
  const fd = filtroExpedientes(req.user!, 'e', pd);
  const [clientes, expedientes, documentos, vehiculos, trabajadores] = await Promise.all([
    q(`SELECT id, codigo, nombre, nif, estado, tipo FROM clientes WHERE estado <> 'bloqueado' AND f_norm(nombre || ' ' || coalesce(nif,'') || ' ' || codigo || ' ' || coalesce(email,'') || ' ' || coalesce(telefono,'')) LIKE f_norm($1) ORDER BY nombre LIMIT 8`, [like]),
    q(`SELECT e.id, e.numero, e.asunto, e.estado, c.nombre AS cliente, d.codigo AS departamento_codigo, d.color AS departamento_color
      FROM expedientes e JOIN clientes c ON c.id = e.cliente_id JOIN departamentos d ON d.id = e.departamento_id
      WHERE ${fe} AND f_norm(e.numero || ' ' || e.asunto || ' ' || coalesce(e.numero_registro,'') || ' ' || c.nombre) LIKE f_norm($1) ORDER BY e.fecha_apertura DESC LIMIT 8`, pe),
    q(`SELECT d.id, d.nombre, d.tipo_documento, d.mime, c.nombre AS cliente, e.numero AS expediente_numero FROM documentos d
      LEFT JOIN clientes c ON c.id = d.cliente_id LEFT JOIN expedientes e ON e.id = d.expediente_id
      WHERE d.es_ultima AND (d.expediente_id IS NULL OR ${fd}) AND NOT d.confidencial AND f_norm(d.nombre || ' ' || f_arr(d.etiquetas) || ' ' || d.nombre_archivo) LIKE f_norm($1) ORDER BY d.created_at DESC LIMIT 8`, pd),
    q(`SELECT v.id, v.matricula, v.marca, v.modelo, c.nombre AS cliente FROM vehiculos v LEFT JOIN clientes c ON c.id = v.cliente_id
      WHERE f_norm(v.matricula || ' ' || coalesce(v.bastidor,'') || ' ' || coalesce(v.marca,'') || ' ' || coalesce(v.modelo,'')) LIKE f_norm($1) LIMIT 6`, [like.replace(/\s/g, '')]),
    q(`SELECT t.id, t.nombre, t.nif, c.nombre AS empresa FROM trabajadores t JOIN clientes c ON c.id = t.empresa_id
      WHERE f_norm(t.nombre || ' ' || coalesce(t.nif,'')) LIKE f_norm($1) LIMIT 6`, [like]),
  ]);
  res.json({ clientes, expedientes, documentos, vehiculos, trabajadores });
}));
