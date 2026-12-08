import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db.js';
import { ah, HttpError, invalido, noEncontrado } from '../lib/errores.js';
import { requiere, tiene } from '../lib/auth.js';
import { actuacion, auditar } from '../lib/auditoria.js';
import { cifrar, descifrar, ultimos4 } from '../lib/cifrado.js';
import { actualizar, cambios, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { email, fecha, idReq, nifOpcional, txt, txtReq } from '../lib/validacion.js';

export const laboralRouter = Router();

const esquema = z.object({
  empresa_id: idReq,
  nombre: txtReq(200),
  nif: nifOpcional,
  naf: z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.replace(/[\s/-]/g, '')) : v),
    z.string().regex(/^\d{12}$/, 'El nº de afiliación a la Seguridad Social tiene 12 dígitos').nullable()).optional(),
  fecha_nacimiento: fecha,
  email,
  telefono: txt(30),
  puesto: txt(150),
  grupo_cotizacion: txt(10),
  tipo_contrato: txt(60),
  codigo_contrato: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{3}$/, 'Clave de contrato: 3 dígitos').nullable().optional()),
  jornada: txt(60),
  convenio: txt(250),
  fecha_alta: fecha,
  fecha_fin_contrato: fecha,
  fecha_baja: fecha,
  motivo_baja: txt(200),
  estado: z.enum(['alta', 'baja', 'it', 'excedencia']).default('alta'),
  observaciones: txt(5000),
});

const presentar = (t: any, ver: boolean) => {
  const { naf_cifrado, ...r } = t;
  return { ...r, naf: ver ? descifrar(naf_cifrado) : null, naf_enmascarado: t.naf_ultimos ? `********${t.naf_ultimos}` : null };
};

laboralRouter.get('/trabajadores', ah(async (req, res) => {
  const Q = req.query as Record<string, string>;
  const params: unknown[] = [];
  const w = ['TRUE'];
  if (Q.empresa_id) { params.push(Q.empresa_id); w.push(`t.empresa_id = $${params.length}`); }
  if (Q.estado) { params.push(Q.estado); w.push(`t.estado = $${params.length}`); }
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`f_norm(t.nombre || ' ' || coalesce(t.nif,'') || ' ' || c.nombre) LIKE f_norm($${params.length})`); }
  if (Q.fin_contrato_dias) { params.push(Number(Q.fin_contrato_dias)); w.push(`t.estado <> 'baja' AND t.fecha_fin_contrato BETWEEN current_date AND current_date + $${params.length}::int`); }
  const sql = `SELECT t.id, t.empresa_id, t.nombre, t.nif, t.naf_ultimos, t.puesto, t.tipo_contrato, t.codigo_contrato, t.jornada, t.fecha_alta, t.fecha_fin_contrato,
      t.fecha_baja, t.estado, t.convenio, c.nombre AS empresa, c.codigo AS empresa_codigo,
      (SELECT count(*)::int FROM expedientes e WHERE e.trabajador_id = t.id) AS expedientes
    FROM trabajadores t JOIN clientes c ON c.id = t.empresa_id`;
  res.json(await paginado(sql, w.join(' AND '), params, orden(Q, { nombre: 't.nombre', empresa: 'c.nombre', fecha_alta: 't.fecha_alta', fin: 't.fecha_fin_contrato' }, 't.nombre ASC'), paginacion(Q, 50)));
}));

laboralRouter.get('/trabajadores/:id', ah(async (req, res) => {
  const t = await q1<any>(`SELECT t.*, c.nombre AS empresa, c.codigo AS empresa_codigo FROM trabajadores t JOIN clientes c ON c.id = t.empresa_id WHERE t.id = $1`, [req.params.id]);
  if (!t) throw noEncontrado('Trabajador');
  await auditar(req, 'ver', 'trabajador', t.id);
  res.json(presentar(t, tiene(req.user, 'ver_datos_bancarios')));
}));

laboralRouter.post('/trabajadores', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  const emp = await q1<any>('SELECT tipo FROM clientes WHERE id = $1', [d.empresa_id]);
  if (!emp) throw invalido('Empresa no encontrada');
  if (emp.tipo === 'particular') throw invalido('La empresa empleadora debe ser un cliente de tipo empresa, autónomo o entidad');
  if (d.fecha_fin_contrato && d.fecha_alta && d.fecha_fin_contrato < d.fecha_alta) throw invalido('La fecha de fin de contrato es anterior al alta');
  const { naf, ...resto } = d;
  const t = await tx(async (c) => {
    const t = await insertar('trabajadores', { ...resto, naf_cifrado: cifrar(naf), naf_ultimos: ultimos4(naf) }, c);
    await actuacion(c, { cliente_id: d.empresa_id, usuario_id: req.user!.id, tipo: 'laboral', descripcion: `Trabajador registrado: ${t.nombre}` });
    return t;
  });
  await auditar(req, 'crear', 'trabajador', t.id);
  res.status(201).json({ id: t.id });
}));

laboralRouter.put('/trabajadores/:id', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.partial().parse(req.body);
  const { naf, ...resto } = d;
  const datos: any = { ...resto };
  if (naf !== undefined) { datos.naf_cifrado = cifrar(naf); datos.naf_ultimos = ultimos4(naf); }
  if (d.estado === 'baja' && !d.fecha_baja) datos.fecha_baja = new Date().toISOString().slice(0, 10);
  await tx(async (c) => {
    const r = await actualizar<any>('trabajadores', Number(req.params.id), datos, c);
    if (!r) throw noEncontrado('Trabajador');
    const ch = cambios(r.antes, r.despues, ['estado', 'puesto', 'tipo_contrato', 'jornada', 'fecha_fin_contrato', 'fecha_baja', 'convenio']);
    if (ch.length) await actuacion(c, { cliente_id: r.despues.empresa_id, usuario_id: req.user!.id, tipo: 'laboral', descripcion: `Trabajador ${r.despues.nombre}: ${ch.map((x) => x.campo.replace(/_/g, ' ')).join(', ')} modificado`, datos: ch });
    if (d.fecha_fin_contrato !== undefined && r.antes.fecha_fin_contrato !== r.despues.fecha_fin_contrato) {
      await q(`DELETE FROM vencimientos WHERE trabajador_id = $1 AND origen = 'contrato' AND NOT completado`, [r.despues.id], c);
    }
    if (d.estado === 'baja') await q(`UPDATE vencimientos SET completado = true WHERE trabajador_id = $1 AND origen = 'contrato'`, [r.despues.id], c);
  });
  await auditar(req, 'modificar', 'trabajador', req.params.id, { campos: Object.keys(d) });
  res.json({ ok: true });
}));

laboralRouter.delete('/trabajadores/:id', requiere('eliminar'), ah(async (req, res) => {
  const rel = await q1<any>(`SELECT (SELECT count(*) FROM expedientes WHERE trabajador_id = $1)::int AS e, (SELECT count(*) FROM documentos WHERE trabajador_id = $1)::int AS d`, [req.params.id]);
  if (rel.e || rel.d) throw new HttpError(409, 'El trabajador tiene expedientes o documentos. Márquelo como «baja» para conservar el histórico.');
  await q('DELETE FROM trabajadores WHERE id = $1', [req.params.id]);
  await auditar(req, 'eliminar', 'trabajador', req.params.id);
  res.json({ ok: true });
}));

/** Resumen laboral: plantilla por empresa, contratos que vencen, IT activas. */
laboralRouter.get('/resumen', ah(async (_req, res) => {
  res.json(await q1(`SELECT
    (SELECT count(*)::int FROM trabajadores WHERE estado <> 'baja') AS trabajadores_activos,
    (SELECT count(DISTINCT empresa_id)::int FROM trabajadores WHERE estado <> 'baja') AS empresas_con_plantilla,
    (SELECT count(*)::int FROM trabajadores WHERE estado = 'it') AS en_it,
    (SELECT count(*)::int FROM trabajadores WHERE estado <> 'baja' AND fecha_fin_contrato BETWEEN current_date AND current_date + 30) AS contratos_vencen_30,
    (SELECT count(*)::int FROM trabajadores WHERE estado <> 'baja' AND fecha_fin_contrato < current_date) AS contratos_vencidos`));
}));
