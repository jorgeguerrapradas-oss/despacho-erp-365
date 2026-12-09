import { Router } from 'express';
import { z } from 'zod';
import { pool, q, q1, siguiente, tx } from '../db.js';
import { ah, invalido, noEncontrado, prohibido, HttpError } from '../lib/errores.js';
import { filtroExpedientes, requiere, tiene } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { cifrar, descifrar, ultimos4 } from '../lib/cifrado.js';
import { actualizar, cambios, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { bool, email, fecha, nifOpcional, txt, txtReq, validarIban } from '../lib/validacion.js';

export const clientesRouter = Router();

const esquema = z.object({
  tipo: z.enum(['particular', 'autonomo', 'empresa', 'entidad'], { error: 'Seleccione el tipo de cliente' }),
  nombre: txtReq(250),
  nif: nifOpcional,
  direccion: txt(300),
  codigo_postal: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/, 'Código postal no válido').nullable().optional()),
  localidad: txt(120),
  provincia: txt(120),
  telefono: z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v),
    z.string().regex(/^[+\d\s()-]{9,20}$/, 'Teléfono no válido').nullable().optional()),
  email,
  persona_contacto: txt(200),
  iban: z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.toUpperCase().replace(/\s/g, '')) : v),
    z.string().nullable().refine((v) => v == null || validarIban(v), 'IBAN no válido (dígitos de control incorrectos)')).optional(),
  titular_cuenta: txt(200),
  observaciones: txt(5000),
  fecha_alta: fecha.optional(),
  estado: z.enum(['activo', 'inactivo', 'potencial']).default('activo'),
});

function presentar(c: any, verBanco: boolean) {
  const { iban_cifrado, ...resto } = c;
  return {
    ...resto,
    iban: verBanco ? descifrar(iban_cifrado) : null,
    iban_enmascarado: c.iban_ultimos ? `ES** **** **** **** **** ${c.iban_ultimos}` : null,
  };
}

clientesRouter.get('/', ah(async (req, res) => {
  const params: unknown[] = [];
  const w: string[] = ["c.estado <> 'bloqueado'"];
  if (req.query.q) {
    params.push(`%${String(req.query.q).toLowerCase()}%`);
    w.push(`f_norm(c.nombre || ' ' || coalesce(c.nif,'') || ' ' || c.codigo || ' ' || coalesce(c.email,'')) LIKE f_norm($${params.length})`);
  }
  for (const k of ['tipo', 'estado', 'provincia']) {
    if (req.query[k]) { params.push(req.query[k]); w.push(`c.${k} = $${params.length}`); }
  }
  if (req.query.departamento_id) {
    params.push(req.query.departamento_id);
    w.push(`EXISTS (SELECT 1 FROM expedientes e WHERE e.cliente_id = c.id AND e.departamento_id = $${params.length})`);
  }
  const sql = `SELECT c.id, c.codigo, c.tipo, c.nombre, c.nif, c.localidad, c.provincia, c.telefono, c.email, c.estado, c.fecha_alta,
      (SELECT count(*)::int FROM expedientes e WHERE e.cliente_id = c.id AND e.estado NOT IN ('finalizado','archivado')) AS expedientes_abiertos,
      (SELECT array_agg(DISTINCT d.codigo) FROM expedientes e JOIN departamentos d ON d.id = e.departamento_id WHERE e.cliente_id = c.id) AS departamentos,
      (SELECT coalesce(sum(f.total - f.cobrado),0) FROM facturas f WHERE f.cliente_id = c.id AND f.estado IN ('emitida','cobro_parcial','impagada')) AS pendiente_cobro
    FROM clientes c`;
  const ord = orden(req.query, { codigo: 'c.codigo', nombre: 'c.nombre', fecha_alta: 'c.fecha_alta', estado: 'c.estado' }, 'c.nombre ASC');
  res.json(await paginado(sql, w.join(' AND '), params, ord, paginacion(req.query)));
}));

clientesRouter.get('/:id', ah(async (req, res) => {
  const c = await q1<any>(`SELECT c.*, u.nombre AS creado_por FROM clientes c LEFT JOIN usuarios u ON u.id = c.created_by WHERE c.id = $1`, [req.params.id]);
  if (!c) throw noEncontrado('Cliente');
  if (c.estado === 'bloqueado' && !tiene(req.user, 'admin')) throw prohibido('Datos bloqueados (art. 32 LOPDGDD). Solo accesibles por el administrador.');
  const params: unknown[] = [c.id];
  const f = filtroExpedientes(req.user!, 'e', params);
  const resumen = await q1(`SELECT
      (SELECT count(*)::int FROM expedientes e WHERE e.cliente_id = $1 AND ${f}) AS expedientes,
      (SELECT count(*)::int FROM expedientes e WHERE e.cliente_id = $1 AND e.estado NOT IN ('finalizado','archivado') AND ${f}) AS expedientes_abiertos,
      (SELECT count(*)::int FROM documentos d WHERE d.cliente_id = $1 AND d.es_ultima) AS documentos,
      (SELECT count(*)::int FROM tareas t WHERE t.cliente_id = $1 AND t.estado <> 'completada') AS tareas_pendientes,
      (SELECT count(*)::int FROM comunicaciones m WHERE m.cliente_id = $1) AS comunicaciones,
      (SELECT count(*)::int FROM trabajadores t WHERE t.empresa_id = $1 AND t.estado <> 'baja') AS trabajadores,
      (SELECT count(*)::int FROM vehiculos v WHERE v.cliente_id = $1) AS vehiculos,
      (SELECT coalesce(sum(total),0) FROM facturas WHERE cliente_id = $1 AND estado <> 'borrador') AS facturado,
      (SELECT coalesce(sum(total - cobrado),0) FROM facturas WHERE cliente_id = $1 AND estado IN ('emitida','cobro_parcial','impagada')) AS pendiente_cobro,
      (SELECT count(*)::int FROM documentos_requeridos r JOIN expedientes e ON e.id = r.expediente_id WHERE e.cliente_id = $1 AND r.estado IN ('pendiente','solicitado') AND e.estado NOT IN ('finalizado','archivado')) AS documentos_pendientes`,
    params);
  const consentimientos = await q('SELECT k.*, u.nombre AS usuario FROM consentimientos k LEFT JOIN usuarios u ON u.id = k.usuario_id WHERE cliente_id = $1 ORDER BY fecha DESC', [c.id]);
  // Acceso a ficha con datos personales: queda registrado
  await auditar(req, 'ver', 'cliente', c.id);
  res.json({ ...presentar(c, tiene(req.user, 'ver_datos_bancarios')), resumen, consentimientos });
}));

clientesRouter.get('/:id/actividad', ah(async (req, res) => {
  const params: unknown[] = [req.params.id];
  const f = filtroExpedientes(req.user!, 'e', params);
  res.json(await q(`SELECT a.*, u.nombre AS usuario, e.numero AS expediente_numero
    FROM actuaciones a LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN expedientes e ON e.id = a.expediente_id
    WHERE a.cliente_id = $1 AND (a.expediente_id IS NULL OR ${f}) ORDER BY a.fecha DESC LIMIT 300`, params));
}));

clientesRouter.post('/', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  if ((d.tipo === 'empresa' || d.tipo === 'autonomo') && !d.nif && d.estado !== 'potencial') {
    throw invalido('El NIF es obligatorio para empresas y autónomos (salvo clientes potenciales)');
  }
  const r = await tx(async (c) => {
    const n = await siguiente('cliente', c);
    const { iban, ...resto } = d;
    const cli = await insertar('clientes', {
      ...resto, codigo: `CLI-${String(n).padStart(5, '0')}`, iban_cifrado: cifrar(iban), iban_ultimos: ultimos4(iban), created_by: req.user!.id,
    }, c);
    await actuacion(c, { cliente_id: cli.id, usuario_id: req.user!.id, tipo: 'creacion', descripcion: `Alta del cliente ${cli.codigo} · ${cli.nombre}` });
    return cli;
  });
  await auditar(req, 'crear', 'cliente', r.id, { codigo: r.codigo });
  res.status(201).json({ id: r.id, codigo: r.codigo });
}));

const CAMPOS_HIST = ['tipo', 'nombre', 'nif', 'direccion', 'codigo_postal', 'localidad', 'provincia', 'telefono', 'email', 'persona_contacto', 'estado', 'titular_cuenta'];

clientesRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.partial().parse(req.body);
  const id = Number(req.params.id);
  const r = await tx(async (c) => {
    const { iban, ...resto } = d;
    const datos: Record<string, unknown> = { ...resto };
    if (iban !== undefined) {
      if (!tiene(req.user, 'ver_datos_bancarios')) throw prohibido('No tiene permiso para modificar datos bancarios');
      datos.iban_cifrado = cifrar(iban); datos.iban_ultimos = ultimos4(iban);
    }
    if (d.estado === 'inactivo') datos.fecha_baja = new Date().toISOString().slice(0, 10);
    if (d.estado === 'activo') datos.fecha_baja = null;
    const r = await actualizar('clientes', id, datos, c);
    if (!r) throw noEncontrado('Cliente');
    if ((r.antes as any).estado === 'bloqueado') throw prohibido('Cliente bloqueado (art. 32 LOPDGDD): no puede modificarse');
    const ch = cambios(r.antes, r.despues, CAMPOS_HIST);
    if (iban !== undefined && (r.antes as any).iban_ultimos !== (r.despues as any).iban_ultimos) ch.push({ campo: 'datos_bancarios', de: '***', a: '***' });
    if (ch.length) await actuacion(c, { cliente_id: id, usuario_id: req.user!.id, tipo: 'cambio', descripcion: `Datos del cliente modificados: ${ch.map((x) => x.campo).join(', ')}`, datos: ch });
    return ch;
  });
  await auditar(req, 'modificar', 'cliente', id, { campos: r.map((x) => x.campo) });
  res.json({ ok: true });
}));

clientesRouter.delete('/:id', requiere('eliminar'), ah(async (req, res) => {
  const rel = await q1<any>(`SELECT
    (SELECT count(*) FROM expedientes WHERE cliente_id = $1)::int AS e,
    (SELECT count(*) FROM facturas WHERE cliente_id = $1)::int AS f,
    (SELECT count(*) FROM documentos WHERE cliente_id = $1)::int AS d`, [req.params.id]);
  if (rel.e || rel.f || rel.d) {
    throw new HttpError(409, 'El cliente tiene expedientes, facturas o documentos. Márquelo como inactivo: la información debe conservarse durante los plazos legales (art. 30 Código de Comercio, art. 66 LGT).');
  }
  await q('DELETE FROM clientes WHERE id = $1', [req.params.id]);
  await auditar(req, 'eliminar', 'cliente', req.params.id);
  res.json({ ok: true });
}));

// ---------- Consentimientos (arts. 6.1.a y 7 RGPD) ----------
clientesRouter.post('/:id/consentimientos', requiere('escribir'), ah(async (req, res) => {
  const d = z.object({ finalidad: txtReq(300), otorgado: bool, medio: txt(100), observaciones: txt(1000) }).parse(req.body);
  const r = await insertar('consentimientos', { ...d, cliente_id: Number(req.params.id), usuario_id: req.user!.id });
  await actuacion(pool, { cliente_id: Number(req.params.id), usuario_id: req.user!.id, tipo: 'consentimiento',
    descripcion: `Consentimiento ${d.otorgado ? 'otorgado' : 'denegado'}: ${d.finalidad}` });
  await auditar(req, 'crear', 'consentimiento', r.id, { cliente_id: req.params.id, finalidad: d.finalidad, otorgado: d.otorgado });
  res.status(201).json(r);
}));
clientesRouter.post('/:id/consentimientos/:cid/revocar', requiere('escribir'), ah(async (req, res) => {
  const r = await q1(`UPDATE consentimientos SET revocado_at = now() WHERE id = $1 AND cliente_id = $2 AND revocado_at IS NULL RETURNING *`, [req.params.cid, req.params.id]);
  if (!r) throw noEncontrado('Consentimiento');
  await auditar(req, 'revocar', 'consentimiento', req.params.cid);
  res.json(r);
}));
