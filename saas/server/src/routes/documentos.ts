import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { config } from '../config.js';
import { ah, invalido, noEncontrado, prohibido } from '../lib/errores.js';
import { exigirExpediente, filtroExpedientes, requiere, tiene } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { actualizar, orden, paginacion, paginado } from '../lib/sql.js';
import { bool, fecha, id, txt } from '../lib/validacion.js';
import { revisarDocumentacionCompleta } from '../lib/automatizaciones.js';

export const documentosRouter = Router();

const EXTENSIONES = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ods', '.odt', '.csv', '.txt', '.rtf', '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.tif', '.tiff', '.heic', '.xml', '.zip', '.msg', '.eml', '.ppt', '.pptx', '.xsig', '.p7s']);
const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!EXTENSIONES.has(ext)) return cb(invalido(`Tipo de archivo no permitido (${ext || 'sin extensión'})`) as any);
    cb(null, true);
  },
});

export const TIPOS_DOCUMENTO = ['dni_nie', 'escritura', 'contrato', 'nomina', 'modelo_tributario', 'justificante_presentacion', 'notificacion',
  'requerimiento', 'resolucion', 'factura', 'certificado', 'poder_representacion', 'permiso_circulacion', 'ficha_tecnica', 'informe',
  'solicitud', 'recurso', 'plantilla', 'otro'];

const limpiarNombre = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '_').slice(0, 120);

/** Carpeta automática por cliente y expediente. */
async function carpeta(clienteId: number | null, expedienteId: number | null, plantilla: boolean): Promise<string> {
  if (plantilla) return 'plantillas';
  const cli = clienteId ? await q1<any>('SELECT codigo FROM clientes WHERE id = $1', [clienteId]) : null;
  const exp = expedienteId ? await q1<any>('SELECT numero FROM expedientes WHERE id = $1', [expedienteId]) : null;
  return path.join('clientes', cli?.codigo ?? 'sin-cliente', exp?.numero ?? '_general');
}

const metadatos = z.object({
  cliente_id: id.optional(), expediente_id: id.optional(), departamento_id: id.optional(), vehiculo_id: id.optional(), trabajador_id: id.optional(),
  tipo_documento: z.enum(TIPOS_DOCUMENTO as [string, ...string[]]).default('otro'),
  nombre: txt(250).optional(),
  etiquetas: z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v ?? []), z.array(z.string().max(50)).max(20)),
  fecha_caducidad: fecha.optional(),
  es_plantilla: bool.optional(),
  confidencial: bool.optional(),
  descripcion: txt(2000).optional(),
  requerido_id: id.optional(),
});

async function guardarArchivo(file: Express.Multer.File, dir: string) {
  const abs = path.join(config.storageDir, dir);
  fs.mkdirSync(abs, { recursive: true });
  const nombre = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${limpiarNombre(file.originalname)}`;
  fs.writeFileSync(path.join(abs, nombre), file.buffer, { mode: 0o600 });
  return { ruta: path.join(dir, nombre), sha256: crypto.createHash('sha256').update(file.buffer).digest('hex') };
}

async function documentoVisible(req: any, idDoc: number) {
  const d = await q1<any>('SELECT * FROM documentos WHERE id = $1', [idDoc]);
  if (!d) throw noEncontrado('Documento');
  if (d.expediente_id) await exigirExpediente(req.user, d.expediente_id);
  if (d.confidencial && !['admin', 'director', 'responsable'].includes(req.user.rol) && d.subido_por !== req.user.id) {
    throw prohibido('Documento confidencial');
  }
  return d;
}

documentosRouter.get('/', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = ['d.es_ultima', `(d.expediente_id IS NULL OR ${filtroExpedientes(req.user!, 'e', params)})`];
  if (!['admin', 'director', 'responsable'].includes(req.user!.rol)) { params.push(req.user!.id); w.push(`(NOT d.confidencial OR d.subido_por = $${params.length})`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(d.nombre || ' ' || d.tipo_documento || ' ' || f_arr(d.etiquetas) || ' ' || coalesce(c.nombre,'') || ' ' || coalesce(e.numero,'')) LIKE f_norm($${params.length})`); }
  for (const k of ['cliente_id', 'expediente_id', 'vehiculo_id', 'trabajador_id', 'tipo_documento']) {
    if (Q[k]) { params.push(Q[k]); w.push(`d.${k} = $${params.length}`); }
  }
  if (Q.departamento_id) { params.push(Q.departamento_id); w.push(`coalesce(d.departamento_id, e.departamento_id) = $${params.length}`); }
  if (Q.sin_expediente === 'true') w.push('d.expediente_id IS NULL');
  if (Q.etiqueta) { params.push(Q.etiqueta); w.push(`$${params.length} = ANY(d.etiquetas)`); }
  if (Q.plantillas === 'true') w.push('d.es_plantilla'); else if (Q.plantillas !== 'todas') w.push('NOT d.es_plantilla');
  if (Q.caducados === 'true') w.push('d.fecha_caducidad IS NOT NULL AND d.fecha_caducidad <= current_date + 30');
  const sql = `SELECT d.id, d.grupo_id, d.version, d.nombre, d.nombre_archivo, d.mime, d.tamano, d.tipo_documento, d.etiquetas, d.fecha_caducidad,
      d.es_plantilla, d.confidencial, d.created_at, d.cliente_id, d.expediente_id, d.vehiculo_id, d.trabajador_id, d.descripcion,
      c.nombre AS cliente, c.codigo AS cliente_codigo, e.numero AS expediente_numero, u.nombre AS subido_por_nombre,
      coalesce(dd.codigo, de.codigo) AS departamento_codigo, coalesce(dd.color, de.color) AS departamento_color
    FROM documentos d LEFT JOIN clientes c ON c.id = d.cliente_id LEFT JOIN expedientes e ON e.id = d.expediente_id
    LEFT JOIN usuarios u ON u.id = d.subido_por LEFT JOIN departamentos dd ON dd.id = d.departamento_id LEFT JOIN departamentos de ON de.id = e.departamento_id`;
  const ord = orden(Q, { nombre: 'd.nombre', created_at: 'd.created_at', tipo: 'd.tipo_documento', caducidad: 'd.fecha_caducidad', cliente: 'c.nombre' }, 'd.created_at DESC');
  res.json(await paginado(sql, w.join(' AND '), params, ord, paginacion(Q, 50)));
}));

documentosRouter.get('/tipos', (_req, res) => { res.json(TIPOS_DOCUMENTO); });

documentosRouter.get('/etiquetas', ah(async (_req, res) => {
  res.json((await q<{ e: string }>(`SELECT DISTINCT unnest(etiquetas) AS e FROM documentos WHERE es_ultima ORDER BY 1`)).map((r) => r.e));
}));

/** Carpetas automáticas: una por cliente y, dentro, una por expediente (más la carpeta general del cliente). */
documentosRouter.get('/carpetas', ah(async (req, res) => {
  const params: unknown[] = [];
  const f = filtroExpedientes(req.user!, 'e', params);
  const conf = ['admin', 'director', 'responsable'].includes(req.user!.rol) ? 'TRUE' : (params.push(req.user!.id), `(NOT d.confidencial OR d.subido_por = $${params.length})`);
  const base = `d.es_ultima AND NOT d.es_plantilla AND (d.expediente_id IS NULL OR ${f}) AND ${conf}`;
  if (!req.query.cliente_id) {
    if (req.query.q) params.push(`%${req.query.q}%`);
    const filtroQ = req.query.q ? `AND f_norm(c.nombre || ' ' || c.codigo) LIKE f_norm($${params.length})` : '';
    return res.json(await q(`SELECT c.id, c.codigo, c.nombre, count(d.id)::int AS documentos, max(d.created_at) AS ultimo
      FROM clientes c JOIN documentos d ON d.cliente_id = c.id LEFT JOIN expedientes e ON e.id = d.expediente_id
      WHERE c.estado <> 'bloqueado' AND ${base} ${filtroQ} GROUP BY c.id ORDER BY c.nombre LIMIT 500`, params));
  }
  params.push(req.query.cliente_id);
  res.json(await q(`SELECT e.id AS expediente_id, coalesce(e.numero, 'General del cliente') AS carpeta, e.asunto, dp.codigo AS departamento_codigo, dp.color AS departamento_color,
      count(d.id)::int AS documentos, max(d.created_at) AS ultimo
    FROM documentos d LEFT JOIN expedientes e ON e.id = d.expediente_id LEFT JOIN departamentos dp ON dp.id = e.departamento_id
    WHERE d.cliente_id = $${params.length} AND ${base} GROUP BY e.id, dp.codigo, dp.color ORDER BY e.numero NULLS FIRST`, params));
}));

/** Documentación pendiente de recibir en expedientes abiertos. */
documentosRouter.get('/pendientes', ah(async (req, res) => {
  const params: unknown[] = [];
  const f = filtroExpedientes(req.user!, 'e', params);
  const w = [f, `r.estado IN ('pendiente','solicitado')`, `e.estado NOT IN ('finalizado','archivado')`];
  if (req.query.cliente_id) { params.push(req.query.cliente_id); w.push(`e.cliente_id = $${params.length}`); }
  if (req.query.departamento_id) { params.push(req.query.departamento_id); w.push(`e.departamento_id = $${params.length}`); }
  res.json(await q(`SELECT r.*, e.numero, e.asunto, e.cliente_id, c.nombre AS cliente, d.codigo AS departamento_codigo, d.color AS departamento_color,
      u.nombre AS responsable, (current_date - coalesce(r.fecha_solicitud, e.fecha_apertura))::int AS dias_espera
    FROM documentos_requeridos r JOIN expedientes e ON e.id = r.expediente_id JOIN clientes c ON c.id = e.cliente_id
    JOIN departamentos d ON d.id = e.departamento_id LEFT JOIN usuarios u ON u.id = e.responsable_id
    WHERE ${w.join(' AND ')} ORDER BY dias_espera DESC LIMIT 500`, params));
}));

documentosRouter.post('/', requiere('escribir'), subida.array('archivos', 10), ah(async (req, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!files.length) throw invalido('Seleccione al menos un archivo');
  const m = metadatos.parse(req.body);
  if (m.es_plantilla && !['admin', 'director', 'responsable'].includes(req.user!.rol)) throw prohibido('Solo responsables pueden gestionar plantillas');
  let clienteId = m.cliente_id ?? null;
  let departamentoId = m.departamento_id ?? null;
  if (m.expediente_id) {
    await exigirExpediente(req.user!, m.expediente_id);
    const e = await q1<any>('SELECT cliente_id, departamento_id FROM expedientes WHERE id = $1', [m.expediente_id]);
    clienteId = e.cliente_id; departamentoId = departamentoId ?? e.departamento_id;
  }
  if (m.vehiculo_id && !clienteId) clienteId = (await q1<any>('SELECT cliente_id FROM vehiculos WHERE id = $1', [m.vehiculo_id]))?.cliente_id ?? null;
  if (m.trabajador_id && !clienteId) clienteId = (await q1<any>('SELECT empresa_id FROM trabajadores WHERE id = $1', [m.trabajador_id]))?.empresa_id ?? null;
  const dir = await carpeta(clienteId, m.expediente_id ?? null, !!m.es_plantilla);
  const creados = await tx(async (c) => {
    const out: any[] = [];
    for (const f of files) {
      f.originalname = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const g = await guardarArchivo(f, dir);
      const d = await q1<any>(`INSERT INTO documentos(grupo_id, cliente_id, expediente_id, departamento_id, vehiculo_id, trabajador_id, tipo_documento, nombre, nombre_archivo,
          ruta, mime, tamano, sha256, etiquetas, fecha_caducidad, es_plantilla, confidencial, descripcion, subido_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
        [crypto.randomUUID(), clienteId, m.expediente_id ?? null, departamentoId, m.vehiculo_id ?? null, m.trabajador_id ?? null, m.tipo_documento,
          (files.length === 1 && m.nombre) || f.originalname.replace(/\.[^.]+$/, ''), f.originalname, g.ruta, f.mimetype || 'application/octet-stream',
          f.size, g.sha256, m.etiquetas, m.fecha_caducidad ?? null, !!m.es_plantilla, !!m.confidencial, m.descripcion ?? null, req.user!.id], c);
      out.push(d);
      if (clienteId || m.expediente_id) {
        await actuacion(c, { expediente_id: m.expediente_id ?? null, cliente_id: clienteId, usuario_id: req.user!.id, tipo: 'documento',
          descripcion: `Documento incorporado: ${d.nombre}`, datos: { documento_id: d.id } });
      }
    }
    // Vincular a la documentación requerida del expediente
    if (m.requerido_id && m.expediente_id) {
      await q(`UPDATE documentos_requeridos SET documento_id = $1, estado = 'recibido', fecha_recepcion = current_date WHERE id = $2 AND expediente_id = $3`,
        [out[0].id, m.requerido_id, m.expediente_id], c);
      await revisarDocumentacionCompleta(c, m.expediente_id, req.user!.id);
    }
    return out;
  });
  await auditar(req, 'crear', 'documento', creados.map((d) => d.id).join(','), { expediente_id: m.expediente_id, cliente_id: clienteId });
  res.status(201).json(creados.map((d) => ({ id: d.id, nombre: d.nombre })));
}));

/** Nueva versión de un documento (control de versiones). */
documentosRouter.post('/:id/version', requiere('escribir'), subida.single('archivo'), ah(async (req, res) => {
  const ant = await documentoVisible(req, Number(req.params.id));
  const f = req.file;
  if (!f) throw invalido('Seleccione el archivo de la nueva versión');
  f.originalname = Buffer.from(f.originalname, 'latin1').toString('utf8');
  const g = await guardarArchivo(f, path.dirname(ant.ruta));
  const nuevo = await tx(async (c) => {
    const max = await q1<{ v: number }>('SELECT max(version)::int AS v FROM documentos WHERE grupo_id = $1', [ant.grupo_id], c);
    await q('UPDATE documentos SET es_ultima = false WHERE grupo_id = $1', [ant.grupo_id], c);
    const d = await q1<any>(`INSERT INTO documentos(grupo_id, version, cliente_id, expediente_id, departamento_id, vehiculo_id, trabajador_id, tipo_documento, nombre,
        nombre_archivo, ruta, mime, tamano, sha256, etiquetas, fecha_caducidad, es_plantilla, confidencial, descripcion, subido_por)
      SELECT grupo_id, $2, cliente_id, expediente_id, departamento_id, vehiculo_id, trabajador_id, tipo_documento, nombre, $3, $4, $5, $6, $7, etiquetas,
        fecha_caducidad, es_plantilla, confidencial, coalesce($8, descripcion), $9 FROM documentos WHERE id = $1 RETURNING *`,
      [ant.id, max!.v + 1, f.originalname, g.ruta, f.mimetype, f.size, g.sha256, req.body?.descripcion || null, req.user!.id], c);
    await q('UPDATE documentos_requeridos SET documento_id = $1 WHERE documento_id = $2', [d.id, ant.id], c);
    if (d.cliente_id || d.expediente_id) {
      await actuacion(c, { expediente_id: d.expediente_id, cliente_id: d.cliente_id, usuario_id: req.user!.id, tipo: 'documento', descripcion: `Nueva versión (v${d.version}) de «${d.nombre}»` });
    }
    return d;
  });
  await auditar(req, 'nueva_version', 'documento', nuevo.id, { anterior: ant.id });
  res.status(201).json({ id: nuevo.id, version: nuevo.version });
}));

documentosRouter.get('/:id/versiones', ah(async (req, res) => {
  const d = await documentoVisible(req, Number(req.params.id));
  res.json(await q(`SELECT d.id, d.version, d.nombre_archivo, d.tamano, d.created_at, d.es_ultima, d.sha256, u.nombre AS subido_por_nombre
    FROM documentos d LEFT JOIN usuarios u ON u.id = d.subido_por WHERE grupo_id = $1 ORDER BY version DESC`, [d.grupo_id]));
}));

documentosRouter.get('/:id', ah(async (req, res) => {
  const d = await documentoVisible(req, Number(req.params.id));
  res.json(d);
}));

/** Descarga o vista previa (inline). Nunca se sirven archivos de forma estática. */
documentosRouter.get('/:id/archivo', ah(async (req, res) => {
  const d = await documentoVisible(req, Number(req.params.id));
  const abs = path.resolve(config.storageDir, d.ruta);
  if (!abs.startsWith(config.storageDir + path.sep) || !fs.existsSync(abs)) throw noEncontrado('Archivo');
  const inline = req.query.vista === 'true' && /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/.test(d.mime);
  await auditar(req, inline ? 'ver' : 'descargar', 'documento', d.id);
  res.setHeader('Content-Type', d.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.nombre_archivo)}`);
  fs.createReadStream(abs).pipe(res);
}));

documentosRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const d = await documentoVisible(req, Number(req.params.id));
  const m = metadatos.pick({ tipo_documento: true, nombre: true, etiquetas: true, fecha_caducidad: true, confidencial: true, descripcion: true, expediente_id: true, es_plantilla: true }).partial().parse(req.body);
  if (m.expediente_id) await exigirExpediente(req.user!, m.expediente_id);
  // los metadatos se aplican a todas las versiones del documento
  const cols = Object.keys(m).filter((k) => (m as any)[k] !== undefined);
  if (cols.length) {
    await q(`UPDATE documentos SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE grupo_id = $1`, [d.grupo_id, ...cols.map((k) => (m as any)[k])]);
  }
  await auditar(req, 'modificar', 'documento', d.id, m);
  res.json({ ok: true });
}));

documentosRouter.delete('/:id', requiere('eliminar'), ah(async (req, res) => {
  const d = await documentoVisible(req, Number(req.params.id));
  const usado = await q1(`SELECT 1 FROM gastos WHERE documento_id IN (SELECT id FROM documentos WHERE grupo_id = $1)
    UNION SELECT 1 FROM expedientes WHERE justificante_documento_id IN (SELECT id FROM documentos WHERE grupo_id = $1)`, [d.grupo_id]);
  if (usado && !tiene(req.user, 'admin')) throw prohibido('El documento es un justificante vinculado; solo el administrador puede eliminarlo.');
  const versiones = await q<any>('SELECT ruta FROM documentos WHERE grupo_id = $1', [d.grupo_id]);
  await tx(async (c) => {
    await q(`UPDATE documentos_requeridos SET documento_id = NULL, estado = 'pendiente', fecha_recepcion = NULL WHERE documento_id IN (SELECT id FROM documentos WHERE grupo_id = $1)`, [d.grupo_id], c);
    await q('DELETE FROM documentos WHERE grupo_id = $1', [d.grupo_id], c);
    if (d.cliente_id || d.expediente_id) await actuacion(c, { expediente_id: d.expediente_id, cliente_id: d.cliente_id, usuario_id: req.user!.id, tipo: 'documento', descripcion: `Documento eliminado: ${d.nombre}` });
  });
  for (const v of versiones) fs.rmSync(path.join(config.storageDir, v.ruta), { force: true });
  await auditar(req, 'eliminar', 'documento', d.id, { nombre: d.nombre, versiones: versiones.length });
  res.json({ ok: true });
}));
