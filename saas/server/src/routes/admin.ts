import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { config } from '../config.js';
import { ah, invalido, noEncontrado } from '../lib/errores.js';
import { requiere } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { orden, paginacion, paginado } from '../lib/sql.js';
import { txtReq } from '../lib/validacion.js';
import { ejecutarTareasDiarias } from '../lib/automatizaciones.js';
import { leerConfig } from './maestros.js';

export const adminRouter = Router();

// ---------- Registro de accesos y modificaciones ----------
adminRouter.get('/auditoria', requiere('ver_auditoria'), ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = ['TRUE'];
  for (const k of ['usuario_id', 'accion', 'entidad', 'entidad_id']) if (Q[k]) { params.push(Q[k]); w.push(`a.${k} = $${params.length}`); }
  if (Q.desde) { params.push(Q.desde); w.push(`a.created_at >= $${params.length}`); }
  if (Q.hasta) { params.push(Q.hasta); w.push(`a.created_at < ($${params.length}::date + 1)`); }
  res.json(await paginado(`SELECT a.*, u.nombre AS usuario FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id`, w.join(' AND '), params,
    orden(Q, { fecha: 'a.created_at' }, 'a.created_at DESC'), paginacion(Q, 50)));
}));

adminRouter.get('/sesiones', requiere('gestionar_usuarios'), ah(async (_req, res) => {
  res.json(await q(`SELECT s.id, s.created_at, s.ultima_actividad, s.ip, s.user_agent, u.nombre, u.email FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE NOT s.revocada AND s.expira_at > now() AND s.ultima_actividad > now() - make_interval(mins => $1) ORDER BY s.ultima_actividad DESC`, [config.sessionIdleMinutes]));
}));
adminRouter.delete('/sesiones/:id', requiere('gestionar_usuarios'), ah(async (req, res) => {
  await q('UPDATE sesiones SET revocada = true WHERE id = $1', [req.params.id]);
  await auditar(req, 'revocar_sesion', 'sesion', req.params.id);
  res.json({ ok: true });
}));

// ---------- Automatizaciones ----------
adminRouter.post('/automatizaciones/ejecutar', requiere('configurar'), ah(async (req, res) => {
  const r = await ejecutarTareasDiarias({ forzarInforme: true, usuarioId: req.user!.id });
  await auditar(req, 'ejecutar', 'automatizaciones', null, r);
  res.json(r);
}));
adminRouter.get('/automatizaciones/ejecuciones', requiere('configurar'), ah(async (_req, res) => {
  res.json(await q('SELECT * FROM ejecuciones_automatizacion ORDER BY inicio DESC LIMIT 50'));
}));

// ---------- Estado del sistema ----------
function tamanoDir(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    t += e.isDirectory() ? tamanoDir(p) : fs.statSync(p).size;
  }
  return t;
}
adminRouter.get('/estado', requiere('configurar'), ah(async (_req, res) => {
  const db = await q1<any>(`SELECT pg_database_size(current_database())::bigint AS bytes`);
  const ult = await q1(`SELECT * FROM ejecuciones_automatizacion ORDER BY inicio DESC LIMIT 1`);
  const cont = await q1(`SELECT (SELECT count(*) FROM clientes)::int AS clientes, (SELECT count(*) FROM expedientes)::int AS expedientes,
    (SELECT count(*) FROM documentos)::int AS documentos, (SELECT count(*) FROM auditoria)::int AS registros_auditoria`);
  res.json({ base_datos_bytes: db.bytes, documentos_bytes: tamanoDir(config.storageDir), ultima_automatizacion: ult, ...cont,
    sesion_inactividad_minutos: config.sessionIdleMinutes, cron_activo: config.automationsCron });
}));

// ---------- Política de conservación y supresión (art. 5.1.e RGPD, art. 32 LOPDGDD) ----------
const CONSERVACION_DEFECTO = { anios_clientes_inactivos: 6, anios_facturas: 6, anios_blanqueo: 10, anios_auditoria: 2 };

adminRouter.get('/conservacion', requiere('admin'), ah(async (_req, res) => {
  const cfg = { ...CONSERVACION_DEFECTO, ...(await leerConfig('conservacion', {})) };
  const candidatosBloqueo = await q(`SELECT c.id, c.codigo, c.nombre, c.fecha_baja, c.estado,
      (SELECT max(fecha_emision) FROM facturas f WHERE f.cliente_id = c.id) AS ultima_factura,
      (SELECT max(coalesce(fecha_finalizacion, updated_at::date)) FROM expedientes e WHERE e.cliente_id = c.id) AS ultimo_expediente
    FROM clientes c WHERE c.estado = 'inactivo' AND c.fecha_baja IS NOT NULL AND c.fecha_baja < current_date - make_interval(years => $1)
      AND NOT EXISTS (SELECT 1 FROM expedientes e WHERE e.cliente_id = c.id AND e.estado NOT IN ('finalizado','archivado'))
    ORDER BY c.fecha_baja`, [cfg.anios_clientes_inactivos]);
  const candidatosSupresion = await q(`SELECT c.id, c.codigo, c.nombre, c.bloqueado_at FROM clientes c
    WHERE c.estado = 'bloqueado' AND c.bloqueado_at < now() - make_interval(years => $1)
      AND NOT EXISTS (SELECT 1 FROM facturas f WHERE f.cliente_id = c.id AND f.fecha_emision > current_date - make_interval(years => $2))
    ORDER BY c.bloqueado_at`, [Math.max(cfg.anios_blanqueo - cfg.anios_clientes_inactivos, 0), cfg.anios_facturas]);
  const bloqueados = await q(`SELECT id, codigo, nombre, bloqueado_at FROM clientes WHERE estado = 'bloqueado' ORDER BY bloqueado_at DESC`);
  res.json({ configuracion: cfg, candidatos_bloqueo: candidatosBloqueo, candidatos_supresion: candidatosSupresion, bloqueados });
}));

adminRouter.post('/clientes/:id/bloquear', requiere('admin'), ah(async (req, res) => {
  const { motivo } = z.object({ motivo: txtReq(500) }).parse(req.body);
  const c = await q1<any>('SELECT * FROM clientes WHERE id = $1', [req.params.id]);
  if (!c) throw noEncontrado('Cliente');
  const abiertos = await q1<any>(`SELECT count(*)::int AS n FROM expedientes WHERE cliente_id = $1 AND estado NOT IN ('finalizado','archivado')`, [c.id]);
  if (abiertos.n) throw invalido('El cliente tiene expedientes abiertos');
  await tx(async (cx) => {
    await q(`UPDATE clientes SET estado = 'bloqueado', bloqueado_at = now(), fecha_baja = coalesce(fecha_baja, current_date), updated_at = now() WHERE id = $1`, [c.id], cx);
    await actuacion(cx, { cliente_id: c.id, usuario_id: req.user!.id, tipo: 'rgpd', descripcion: `Datos bloqueados (art. 32 LOPDGDD). Motivo: ${motivo}` });
  });
  await auditar(req, 'bloquear', 'cliente', c.id, { motivo });
  res.json({ ok: true });
}));

adminRouter.post('/clientes/:id/desbloquear', requiere('admin'), ah(async (req, res) => {
  const { motivo } = z.object({ motivo: txtReq(500) }).parse(req.body);
  await tx(async (cx) => {
    const r = await q1(`UPDATE clientes SET estado = 'inactivo', bloqueado_at = NULL, updated_at = now() WHERE id = $1 AND estado = 'bloqueado' RETURNING id`, [req.params.id], cx);
    if (!r) throw invalido('El cliente no está bloqueado');
    await actuacion(cx, { cliente_id: Number(req.params.id), usuario_id: req.user!.id, tipo: 'rgpd', descripcion: `Datos desbloqueados. Motivo: ${motivo}` });
  });
  await auditar(req, 'desbloquear', 'cliente', req.params.id, { motivo });
  res.json({ ok: true });
}));

/** Supresión definitiva por anonimización, una vez transcurridos los plazos de conservación. */
adminRouter.post('/clientes/:id/anonimizar', requiere('admin'), ah(async (req, res) => {
  const { confirmacion } = z.object({ confirmacion: z.string() }).parse(req.body);
  const c = await q1<any>('SELECT * FROM clientes WHERE id = $1', [req.params.id]);
  if (!c) throw noEncontrado('Cliente');
  if (confirmacion !== c.codigo) throw invalido(`Escriba el código del cliente (${c.codigo}) para confirmar`);
  if (c.estado !== 'bloqueado') throw invalido('Solo se pueden anonimizar clientes previamente bloqueados');
  const cfg = { ...CONSERVACION_DEFECTO, ...(await leerConfig('conservacion', {})) };
  const reciente = await q1(`SELECT 1 FROM facturas WHERE cliente_id = $1 AND fecha_emision > current_date - make_interval(years => $2)`, [c.id, cfg.anios_facturas]);
  if (reciente) throw invalido(`Hay facturas con menos de ${cfg.anios_facturas} años: deben conservarse (art. 30 Código de Comercio, art. 19 RD 1619/2012)`);
  const docs = await q<any>('SELECT ruta FROM documentos WHERE cliente_id = $1', [c.id]);
  await tx(async (cx) => {
    const nombre = `Cliente anonimizado ${c.codigo}`;
    await q(`UPDATE clientes SET nombre = $2, nif = NULL, direccion = NULL, codigo_postal = NULL, telefono = NULL, email = NULL, persona_contacto = NULL,
      iban_cifrado = NULL, iban_ultimos = NULL, titular_cuenta = NULL, observaciones = NULL, updated_at = now() WHERE id = $1`, [c.id, nombre], cx);
    await q(`UPDATE trabajadores SET nombre = 'Trabajador anonimizado', nif = NULL, naf_cifrado = NULL, naf_ultimos = NULL, email = NULL, telefono = NULL, fecha_nacimiento = NULL, observaciones = NULL WHERE empresa_id = $1`, [c.id], cx);
    await q(`UPDATE comunicaciones SET contenido = NULL, asunto = '[anonimizado]' WHERE cliente_id = $1`, [c.id], cx);
    await q(`UPDATE facturas SET cliente_snapshot = jsonb_build_object('nombre', $2::text) WHERE cliente_id = $1`, [c.id, nombre], cx);
    await q(`UPDATE expedientes SET descripcion = NULL, notas_internas = NULL WHERE cliente_id = $1`, [c.id], cx);
    await q(`UPDATE vehiculos SET titular_actual = NULL, titular_anterior = NULL, observaciones = NULL WHERE cliente_id = $1`, [c.id], cx);
    await q(`UPDATE documentos_requeridos SET documento_id = NULL WHERE documento_id IN (SELECT id FROM documentos WHERE cliente_id = $1)`, [c.id], cx);
    await q(`UPDATE gastos SET documento_id = NULL WHERE documento_id IN (SELECT id FROM documentos WHERE cliente_id = $1)`, [c.id], cx);
    await q(`UPDATE expedientes SET justificante_documento_id = NULL WHERE cliente_id = $1`, [c.id], cx);
    await q(`DELETE FROM documentos WHERE cliente_id = $1`, [c.id], cx);
    await q(`DELETE FROM consentimientos WHERE cliente_id = $1`, [c.id], cx);
    await q(`UPDATE actuaciones SET datos = NULL WHERE cliente_id = $1`, [c.id], cx);
  });
  for (const d of docs) fs.rmSync(path.join(config.storageDir, d.ruta), { force: true });
  await auditar(req, 'anonimizar', 'cliente', c.id, { codigo: c.codigo, documentos_eliminados: docs.length });
  res.json({ ok: true, documentos_eliminados: docs.length });
}));

/** Purga del registro de auditoría anterior al plazo configurado. */
adminRouter.post('/auditoria/purgar', requiere('admin'), ah(async (req, res) => {
  const cfg = { ...CONSERVACION_DEFECTO, ...(await leerConfig('conservacion', {})) };
  const r = await q(`DELETE FROM auditoria WHERE created_at < now() - make_interval(years => $1) RETURNING id`, [cfg.anios_auditoria]);
  await auditar(req, 'purgar', 'auditoria', null, { eliminados: r.length, anios: cfg.anios_auditoria });
  res.json({ eliminados: r.length });
}));
