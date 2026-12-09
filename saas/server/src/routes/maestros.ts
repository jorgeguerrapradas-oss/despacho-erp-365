import { Router } from 'express';
import { z } from 'zod';
import { q, q1 } from '../db.js';
import { ah, noEncontrado, invalido } from '../lib/errores.js';
import { requiere } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { actualizar, insertar } from '../lib/sql.js';
import { bool, idReq, id, num, txt, txtReq } from '../lib/validacion.js';

export const maestrosRouter = Router();

// ---------- Departamentos ----------
maestrosRouter.get('/departamentos', ah(async (_req, res) => {
  res.json(await q('SELECT * FROM departamentos ORDER BY id'));
}));
maestrosRouter.put('/departamentos/:id', requiere('configurar'), ah(async (req, res) => {
  const d = z.object({ nombre: txtReq(100), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color no válido') }).partial().parse(req.body);
  const r = await actualizar('departamentos', Number(req.params.id), d, undefined, false);
  if (!r) throw noEncontrado('Departamento');
  await auditar(req, 'modificar', 'departamento', req.params.id, d);
  res.json(r.despues);
}));

// ---------- Tipos de trámite (alimentan las automatizaciones) ----------
const esquemaTipo = z.object({
  departamento_id: idReq,
  codigo: txtReq(30).transform((s) => s.toUpperCase()),
  nombre: txtReq(200),
  plazo_dias: num,
  plazo_habiles: bool.optional(),
  base_legal: txt(500),
  honorarios_defecto: num,
  tareas_plantilla: z.array(z.object({ titulo: txtReq(200), dias: z.coerce.number().int().min(0).max(3650).default(0) })).default([]),
  documentos_requeridos: z.array(z.string().trim().min(1).max(200)).default([]),
  activo: bool.optional(),
});
maestrosRouter.get('/tipos-tramite', ah(async (req, res) => {
  const params: unknown[] = [];
  let where = 'TRUE';
  if (req.query.departamento_id) { params.push(req.query.departamento_id); where += ` AND t.departamento_id = $${params.length}`; }
  if (req.query.activos === 'true') where += ' AND t.activo';
  res.json(await q(`SELECT t.*, d.codigo AS departamento_codigo, d.nombre AS departamento, d.color
    FROM tipos_tramite t JOIN departamentos d ON d.id = t.departamento_id WHERE ${where} ORDER BY d.id, t.nombre`, params));
}));
maestrosRouter.post('/tipos-tramite', requiere('configurar'), ah(async (req, res) => {
  const d = esquemaTipo.parse(req.body);
  const r = await insertar('tipos_tramite', { ...d, tareas_plantilla: JSON.stringify(d.tareas_plantilla), documentos_requeridos: JSON.stringify(d.documentos_requeridos) });
  await auditar(req, 'crear', 'tipo_tramite', r.id, { codigo: r.codigo });
  res.status(201).json(r);
}));
maestrosRouter.put('/tipos-tramite/:id', requiere('configurar'), ah(async (req, res) => {
  const d = esquemaTipo.partial().parse(req.body);
  const datos: any = { ...d };
  if (d.tareas_plantilla) datos.tareas_plantilla = JSON.stringify(d.tareas_plantilla);
  if (d.documentos_requeridos) datos.documentos_requeridos = JSON.stringify(d.documentos_requeridos);
  const r = await actualizar('tipos_tramite', Number(req.params.id), datos, undefined, false);
  if (!r) throw noEncontrado('Tipo de trámite');
  await auditar(req, 'modificar', 'tipo_tramite', req.params.id, d);
  res.json(r.despues);
}));
maestrosRouter.delete('/tipos-tramite/:id', requiere('configurar'), ah(async (req, res) => {
  const usado = await q1('SELECT 1 FROM expedientes WHERE tipo_tramite_id = $1 LIMIT 1', [req.params.id]);
  if (usado) {
    await q('UPDATE tipos_tramite SET activo = false WHERE id = $1', [req.params.id]);
    return res.json({ ok: true, desactivado: true, mensaje: 'El tipo tiene expedientes; se ha desactivado en lugar de eliminarse.' });
  }
  await q('DELETE FROM tipos_tramite WHERE id = $1', [req.params.id]);
  await auditar(req, 'eliminar', 'tipo_tramite', req.params.id);
  res.json({ ok: true });
}));

// ---------- Conceptos de facturación ----------
const esquemaConcepto = z.object({
  codigo: txtReq(30).transform((s) => s.toUpperCase()),
  descripcion: txtReq(300),
  precio: z.coerce.number().min(0),
  iva_pct: z.coerce.number().refine((v) => [0, 4, 10, 21].includes(v), 'Tipo de IVA no válido (0, 4, 10 o 21 %)'),
  aplica_retencion: bool,
  es_suplido: bool.optional(),
  departamento_id: id,
  activo: bool.optional(),
});
maestrosRouter.get('/conceptos', ah(async (req, res) => {
  res.json(await q(`SELECT c.*, d.codigo AS departamento_codigo FROM conceptos_facturacion c
    LEFT JOIN departamentos d ON d.id = c.departamento_id ${req.query.activos === 'true' ? 'WHERE c.activo' : ''} ORDER BY c.codigo`));
}));
maestrosRouter.post('/conceptos', requiere('facturar'), ah(async (req, res) => {
  const d = esquemaConcepto.parse(req.body);
  if (d.es_suplido && d.iva_pct !== 0) throw invalido('Los suplidos no llevan IVA (art. 78.Tres.3.º Ley 37/1992)');
  const r = await insertar('conceptos_facturacion', d);
  await auditar(req, 'crear', 'concepto', r.id);
  res.status(201).json(r);
}));
maestrosRouter.put('/conceptos/:id', requiere('facturar'), ah(async (req, res) => {
  const d = esquemaConcepto.partial().parse(req.body);
  const r = await actualizar('conceptos_facturacion', Number(req.params.id), d, undefined, false);
  if (!r) throw noEncontrado('Concepto');
  await auditar(req, 'modificar', 'concepto', req.params.id, d);
  res.json(r.despues);
}));
maestrosRouter.delete('/conceptos/:id', requiere('facturar'), ah(async (req, res) => {
  const usado = await q1('SELECT 1 FROM lineas_documento WHERE concepto_id = $1 LIMIT 1', [req.params.id]);
  if (usado) {
    await q('UPDATE conceptos_facturacion SET activo = false WHERE id = $1', [req.params.id]);
    return res.json({ ok: true, desactivado: true });
  }
  await q('DELETE FROM conceptos_facturacion WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Configuración general ----------
const CLAVES_PUBLICAS = ['despacho', 'avisos', 'conservacion', 'festivos'];
maestrosRouter.get('/configuracion', ah(async (_req, res) => {
  const filas = await q<{ clave: string; valor: unknown }>('SELECT clave, valor FROM configuracion WHERE clave = ANY($1)', [CLAVES_PUBLICAS]);
  res.json(Object.fromEntries(filas.map((f) => [f.clave, f.valor])));
}));
maestrosRouter.put('/configuracion/:clave', requiere('configurar'), ah(async (req, res) => {
  const clave = req.params.clave as string;
  if (!CLAVES_PUBLICAS.includes(clave)) throw invalido('Clave de configuración no válida');
  const esquemas: Record<string, z.ZodTypeAny> = {
    despacho: z.object({ nombre: txtReq(200), nif: txtReq(20), direccion: txtReq(300), codigo_postal: txt(5), localidad: txt(100),
      provincia: txt(100), telefono: txt(30), email: txt(150), iban: txt(40), serie_facturas: z.string().regex(/^[A-Z]{1,4}$/).default('F'),
      dias_vencimiento_factura: z.coerce.number().int().min(0).max(365).default(30), retencion_defecto: z.coerce.number().min(0).max(47).default(15) }),
    avisos: z.object({ dias: z.array(z.coerce.number().int().min(0).max(365)).min(1), critico_dias: z.coerce.number().int().min(0).max(60) }),
    conservacion: z.object({ anios_clientes_inactivos: z.coerce.number().int().min(1).max(30), anios_facturas: z.coerce.number().int().min(4).max(30),
      anios_blanqueo: z.coerce.number().int().min(10).max(30), anios_auditoria: z.coerce.number().int().min(1).max(10) }),
    festivos: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  };
  const valor = esquemas[clave].parse(req.body);
  await q(`INSERT INTO configuracion(clave, valor) VALUES ($1,$2) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [clave, JSON.stringify(valor)]);
  await auditar(req, 'modificar', 'configuracion', clave);
  res.json(valor);
}));

export async function leerConfig<T = any>(clave: string, defecto: T): Promise<T> {
  const r = await q1<{ valor: T }>('SELECT valor FROM configuracion WHERE clave = $1', [clave]);
  return r?.valor ?? defecto;
}
export async function festivos(): Promise<Set<string>> {
  return new Set(await leerConfig<string[]>('festivos', []));
}
