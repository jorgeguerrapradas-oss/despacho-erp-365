import { Router } from 'express';
import { z } from 'zod';
import { pool, q, q1, tx } from '../db.js';
import { ah, HttpError, invalido, noEncontrado, prohibido } from '../lib/errores.js';
import { exigirExpediente, filtroExpedientes, requiere, tiene } from '../lib/auth.js';
import { actuacion, auditar, notificar } from '../lib/auditoria.js';
import { actualizar, cambios, insertar, orden, paginacion, paginado } from '../lib/sql.js';
import { ESTADOS_EXPEDIENTE, PRIORIDADES, bool, fecha, id, idReq, importe, num, txt, txtReq } from '../lib/validacion.js';
import { alCambiarEstado, alCrearExpediente, numeroExpediente, revisarDocumentacionCompleta, sincronizarVencimientoExpediente } from '../lib/automatizaciones.js';
import { ajustarAHabil, hoyISO, sumarDias, sumarDiasHabiles } from '../lib/fechas.js';
import { festivos } from './maestros.js';
import { pdfExpediente } from '../lib/pdf.js';

export const expedientesRouter = Router();

const esquema = z.object({
  cliente_id: idReq,
  departamento_id: id.optional(),
  tipo_tramite_id: id,
  asunto: txtReq(300),
  descripcion: txt(10000),
  fecha_apertura: fecha.optional(),
  fecha_limite: fecha,
  responsable_id: id,
  colaboradores: z.array(z.coerce.number().int().positive()).optional(),
  prioridad: z.enum(PRIORIDADES).default('media'),
  estado: z.enum(ESTADOS_EXPEDIENTE).default('nuevo'),
  notas_internas: txt(10000),
  proximas_acciones: txt(5000),
  coste: importe,
  honorarios: importe,
  fecha_finalizacion: fecha,
  restringido: bool.optional(),
  trabajador_id: id,
  vehiculo_id: id,
  administracion: txt(100),
  organismo: txt(300),
  numero_registro: txt(100),
  fecha_presentacion: fecha,
  plazo_resolucion_dias: num,
  fecha_notificacion: fecha,
  modelo_tributario: txt(10),
  ejercicio: num,
  periodo: txt(10),
});

const CAMPOS_HIST = ['asunto', 'descripcion', 'fecha_limite', 'responsable_id', 'prioridad', 'coste', 'honorarios', 'tipo_tramite_id',
  'administracion', 'organismo', 'numero_registro', 'fecha_presentacion', 'plazo_resolucion_dias', 'fecha_notificacion',
  'modelo_tributario', 'ejercicio', 'periodo', 'vehiculo_id', 'trabajador_id', 'restringido', 'proximas_acciones', 'fecha_finalizacion'];

const ETIQUETAS: Record<string, string> = {
  asunto: 'asunto', descripcion: 'descripción', fecha_limite: 'fecha límite', responsable_id: 'responsable', prioridad: 'prioridad',
  coste: 'coste', honorarios: 'honorarios', tipo_tramite_id: 'tipo de trámite', administracion: 'administración', organismo: 'organismo',
  numero_registro: 'nº de registro', fecha_presentacion: 'fecha de presentación', plazo_resolucion_dias: 'plazo de resolución',
  fecha_notificacion: 'fecha de notificación', modelo_tributario: 'modelo', ejercicio: 'ejercicio', periodo: 'periodo',
  vehiculo_id: 'vehículo', trabajador_id: 'trabajador', restringido: 'acceso restringido', proximas_acciones: 'próximas acciones', fecha_finalizacion: 'fecha de finalización',
};

const SELECT = `SELECT e.*, c.nombre AS cliente, c.codigo AS cliente_codigo, c.nif AS cliente_nif,
    d.codigo AS departamento_codigo, d.nombre AS departamento, d.color AS departamento_color,
    t.nombre AS tipo_tramite, u.nombre AS responsable,
    v.matricula AS vehiculo_matricula, w.nombre AS trabajador,
    (SELECT count(*)::int FROM documentos_requeridos r WHERE r.expediente_id = e.id AND r.estado IN ('pendiente','solicitado')) AS docs_pendientes,
    (SELECT count(*)::int FROM tareas k WHERE k.expediente_id = e.id AND k.estado <> 'completada') AS tareas_pendientes
  FROM expedientes e
  JOIN clientes c ON c.id = e.cliente_id
  JOIN departamentos d ON d.id = e.departamento_id
  LEFT JOIN tipos_tramite t ON t.id = e.tipo_tramite_id
  LEFT JOIN usuarios u ON u.id = e.responsable_id
  LEFT JOIN vehiculos v ON v.id = e.vehiculo_id
  LEFT JOIN trabajadores w ON w.id = e.trabajador_id`;

expedientesRouter.get('/', ah(async (req, res) => {
  const params: unknown[] = [];
  const w = [filtroExpedientes(req.user!, 'e', params)];
  const Q = req.query as Record<string, string>;
  if (Q.q) { params.push(`%${Q.q}%`); w.push(`(f_norm(e.numero || ' ' || e.asunto || ' ' || coalesce(e.numero_registro,'') || ' ' || c.nombre || ' ' || coalesce(c.nif,'')) LIKE f_norm($${params.length}))`); }
  const igual: Record<string, string> = { cliente_id: 'e.cliente_id', departamento_id: 'e.departamento_id', responsable_id: 'e.responsable_id',
    prioridad: 'e.prioridad', tipo_tramite_id: 'e.tipo_tramite_id', vehiculo_id: 'e.vehiculo_id', trabajador_id: 'e.trabajador_id',
    modelo_tributario: 'e.modelo_tributario', ejercicio: 'e.ejercicio', administracion: 'e.administracion' };
  for (const [k, col] of Object.entries(igual)) if (Q[k]) { params.push(Q[k]); w.push(`${col} = $${params.length}`); }
  if (Q.departamento) { params.push(Q.departamento); w.push(`d.codigo = $${params.length}`); }
  if (Q.estado) { params.push(Q.estado.split(',')); w.push(`e.estado = ANY($${params.length}::estado_expediente[])`); }
  else if (Q.incluir_archivados !== 'true') w.push(`e.estado <> 'archivado'`);
  if (Q.situacion === 'abiertos') w.push(`e.estado NOT IN ('finalizado','archivado')`);
  if (Q.situacion === 'fuera_plazo') w.push(`e.fecha_limite < current_date AND e.estado NOT IN ('finalizado','archivado','resuelto')`);
  if (Q.situacion === 'proximos') w.push(`e.fecha_limite BETWEEN current_date AND current_date + 15 AND e.estado NOT IN ('finalizado','archivado','resuelto')`);
  if (Q.situacion === 'docs_pendientes') w.push(`EXISTS (SELECT 1 FROM documentos_requeridos r WHERE r.expediente_id = e.id AND r.estado IN ('pendiente','solicitado'))`);
  if (Q.mios === 'true') { params.push(req.user!.id); w.push(`(e.responsable_id = $${params.length} OR EXISTS (SELECT 1 FROM expediente_colaboradores x WHERE x.expediente_id = e.id AND x.usuario_id = $${params.length}))`); }
  if (Q.desde) { params.push(Q.desde); w.push(`e.fecha_apertura >= $${params.length}`); }
  if (Q.hasta) { params.push(Q.hasta); w.push(`e.fecha_apertura <= $${params.length}`); }
  if (Q.limite_hasta) { params.push(Q.limite_hasta); w.push(`e.fecha_limite <= $${params.length}`); }
  const ord = orden(Q, { numero: 'e.numero', asunto: 'e.asunto', cliente: 'c.nombre', fecha_apertura: 'e.fecha_apertura', fecha_limite: 'e.fecha_limite',
    prioridad: 'e.prioridad', estado: 'e.estado', responsable: 'u.nombre' }, 'e.fecha_apertura DESC, e.id DESC');
  res.json(await paginado(SELECT, w.join(' AND '), params, ord, paginacion(Q)));
}));

async function cargar(req: any, idExp: number) {
  const params: unknown[] = [idExp];
  const f = filtroExpedientes(req.user, 'e', params);
  const e = await q1<any>(`${SELECT} WHERE e.id = $1 AND ${f}`, params);
  if (!e) {
    const existe = await q1('SELECT 1 FROM expedientes WHERE id = $1', [idExp]);
    throw existe ? prohibido('No tiene acceso a este expediente') : noEncontrado('Expediente');
  }
  return e;
}

expedientesRouter.get('/:id', ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const [colaboradores, documentos_requeridos, cliente] = await Promise.all([
    q(`SELECT u.id, u.nombre FROM expediente_colaboradores x JOIN usuarios u ON u.id = x.usuario_id WHERE x.expediente_id = $1`, [e.id]),
    q(`SELECT r.*, d.nombre AS documento_nombre FROM documentos_requeridos r LEFT JOIN documentos d ON d.id = r.documento_id WHERE r.expediente_id = $1 ORDER BY r.id`, [e.id]),
    q1(`SELECT id, codigo, nombre, nif, tipo, telefono, email, persona_contacto FROM clientes WHERE id = $1`, [e.cliente_id]),
  ]);
  await auditar(req, 'ver', 'expediente', e.id);
  res.json({ ...e, colaboradores, documentos_requeridos, cliente_datos: cliente });
}));

expedientesRouter.get('/:id/historial', ah(async (req, res) => {
  await cargar(req, Number(req.params.id));
  res.json(await q(`SELECT a.*, u.nombre AS usuario FROM actuaciones a LEFT JOIN usuarios u ON u.id = a.usuario_id
    WHERE a.expediente_id = $1 ORDER BY a.fecha DESC, a.id DESC`, [req.params.id]));
}));

/** Calcula la fecha límite sugerida a partir del tipo de trámite (días naturales o hábiles). */
expedientesRouter.get('/calculo/fecha-limite', ah(async (req, res) => {
  const t = await q1<any>('SELECT plazo_dias, plazo_habiles FROM tipos_tramite WHERE id = $1', [req.query.tipo_tramite_id]);
  if (!t?.plazo_dias) return res.json({ fecha_limite: null });
  const desde = String(req.query.desde ?? hoyISO());
  const fest = await festivos();
  res.json({ fecha_limite: t.plazo_habiles ? sumarDiasHabiles(desde, t.plazo_dias, fest) : ajustarAHabil(sumarDias(desde, t.plazo_dias), fest),
    habiles: t.plazo_habiles });
}));

async function crearExpediente(req: any, d: z.infer<typeof esquema>, origen = 'manual', origenId: number | null = null) {
  return tx(async (c) => {
    let departamentoId = d.departamento_id ?? null;
    let fechaLimite = d.fecha_limite;
    let honorarios = d.honorarios;
    if (d.tipo_tramite_id) {
      const t = await q1<any>('SELECT * FROM tipos_tramite WHERE id = $1', [d.tipo_tramite_id], c);
      if (!t) throw invalido('Tipo de trámite no válido');
      // Asignación automática de departamento según el tipo de trámite
      departamentoId = t.departamento_id;
      const apertura = d.fecha_apertura ?? hoyISO();
      if (!fechaLimite && t.plazo_dias) {
        const fest = await festivos();
        fechaLimite = t.plazo_habiles ? sumarDiasHabiles(apertura, t.plazo_dias, fest) : ajustarAHabil(sumarDias(apertura, t.plazo_dias), fest);
      }
      if (!honorarios && t.honorarios_defecto) honorarios = Number(t.honorarios_defecto);
    }
    if (!departamentoId) throw invalido('Indique el departamento o un tipo de trámite');
    const u = req.user;
    if (!tiene(u, 'admin') && u.rol !== 'director' && u.departamento_id && u.departamento_id !== departamentoId && d.responsable_id !== u.id) {
      throw prohibido('Solo puede crear expedientes de su departamento');
    }
    const cli = await q1<any>('SELECT estado FROM clientes WHERE id = $1', [d.cliente_id], c);
    if (!cli) throw invalido('Cliente no encontrado');
    if (cli.estado === 'bloqueado') throw invalido('El cliente está bloqueado (art. 32 LOPDGDD)');
    const apertura = d.fecha_apertura ?? hoyISO();
    const numero = await numeroExpediente(c, departamentoId, apertura);
    const { colaboradores, ...datos } = d;
    const e = await insertar('expedientes', { ...datos, departamento_id: departamentoId, fecha_limite: fechaLimite, honorarios,
      fecha_apertura: apertura, numero, origen, origen_id: origenId, created_by: u.id, responsable_id: d.responsable_id ?? u.id }, c);
    for (const uid of colaboradores ?? []) await q('INSERT INTO expediente_colaboradores VALUES ($1,$2) ON CONFLICT DO NOTHING', [e.id, uid], c);
    await actuacion(c, { expediente_id: e.id, cliente_id: e.cliente_id, usuario_id: u.id, tipo: 'creacion',
      descripcion: origen === 'duplicado' ? `Expediente creado por duplicación` : `Apertura del expediente ${e.numero}` });
    await alCrearExpediente(c, e, u.id);
    return e;
  });
}

expedientesRouter.post('/', requiere('escribir'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  const e = await crearExpediente(req, d);
  await auditar(req, 'crear', 'expediente', e.id, { numero: e.numero });
  res.status(201).json({ id: e.id, numero: e.numero });
}));

expedientesRouter.put('/:id', requiere('escribir'), ah(async (req, res) => {
  const idExp = Number(req.params.id);
  const actual = await cargar(req, idExp);
  if (actual.estado === 'archivado' && req.body.estado !== undefined && req.body.estado !== 'archivado') throw invalido('Use «Desarchivar» para reabrir el expediente');
  const d = esquema.partial().omit({ cliente_id: true }).parse(req.body);
  const { colaboradores, ...datos } = d;
  if (d.departamento_id && d.departamento_id !== actual.departamento_id && !['admin', 'director'].includes(req.user!.rol)) {
    throw prohibido('Solo dirección puede cambiar el departamento de un expediente');
  }
  if (d.restringido !== undefined && !['admin', 'director', 'responsable'].includes(req.user!.rol)) throw prohibido('No puede cambiar la restricción de acceso');
  await tx(async (c) => {
    let extra: Record<string, unknown> = {};
    if (d.estado && d.estado !== actual.estado) {
      extra = await alCambiarEstado(c, { ...actual, ...datos }, actual.estado, d.estado, req.user!.id);
      if (d.estado === 'archivado') extra.estado_previo = actual.estado;
    }
    const r = await actualizar<any>('expedientes', idExp, { ...datos, ...extra }, c);
    const ch = cambios(r!.antes, r!.despues, CAMPOS_HIST);
    if (d.estado && d.estado !== actual.estado) {
      await actuacion(c, { expediente_id: idExp, usuario_id: req.user!.id, tipo: 'cambio_estado',
        descripcion: `Estado: ${actual.estado.replace(/_/g, ' ')} → ${d.estado.replace(/_/g, ' ')}`, datos: { de: actual.estado, a: d.estado } });
    }
    if (ch.length) {
      await actuacion(c, { expediente_id: idExp, usuario_id: req.user!.id, tipo: 'cambio',
        descripcion: `Modificado: ${ch.map((x) => ETIQUETAS[x.campo] ?? x.campo).join(', ')}`, datos: ch });
    }
    if (d.notas_internas !== undefined && d.notas_internas !== actual.notas_internas) {
      await actuacion(c, { expediente_id: idExp, usuario_id: req.user!.id, tipo: 'nota', descripcion: 'Notas internas actualizadas' });
    }
    if (colaboradores) {
      await q('DELETE FROM expediente_colaboradores WHERE expediente_id = $1', [idExp], c);
      for (const uid of colaboradores) await q('INSERT INTO expediente_colaboradores VALUES ($1,$2) ON CONFLICT DO NOTHING', [idExp, uid], c);
    }
    if (d.responsable_id && d.responsable_id !== actual.responsable_id && d.responsable_id !== req.user!.id) {
      await notificar(c, d.responsable_id, { titulo: `Se le ha asignado el expediente ${actual.numero}`, mensaje: actual.asunto, enlace: `/expedientes/${idExp}` });
    }
    await sincronizarVencimientoExpediente(c, r!.despues);
  });
  await auditar(req, 'modificar', 'expediente', idExp, { campos: Object.keys(d) });
  res.json({ ok: true });
}));

expedientesRouter.post('/:id/duplicar', requiere('escribir'), ah(async (req, res) => {
  const o = await cargar(req, Number(req.params.id));
  const colab = await q<{ usuario_id: number }>('SELECT usuario_id FROM expediente_colaboradores WHERE expediente_id = $1', [o.id]);
  const d = esquema.parse({
    cliente_id: req.body?.cliente_id ?? o.cliente_id, departamento_id: o.departamento_id, tipo_tramite_id: o.tipo_tramite_id,
    asunto: `${o.asunto} (copia)`, descripcion: o.descripcion, responsable_id: o.responsable_id, prioridad: o.prioridad,
    colaboradores: colab.map((x) => x.usuario_id), coste: o.coste, honorarios: o.honorarios, administracion: o.administracion,
    organismo: o.organismo, modelo_tributario: o.modelo_tributario, ejercicio: o.ejercicio, periodo: o.periodo,
    vehiculo_id: o.vehiculo_id, trabajador_id: o.trabajador_id, notas_internas: o.notas_internas, restringido: o.restringido,
    fecha_limite: null, estado: 'nuevo',
  });
  const e = await crearExpediente(req, d, 'duplicado', o.id);
  await actuacion(pool, { expediente_id: o.id, usuario_id: req.user!.id, tipo: 'actuacion', descripcion: `Duplicado como ${e.numero}` });
  await auditar(req, 'duplicar', 'expediente', o.id, { nuevo: e.numero });
  res.status(201).json({ id: e.id, numero: e.numero });
}));

expedientesRouter.post('/:id/archivar', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  if (e.estado === 'archivado') throw invalido('El expediente ya está archivado');
  await tx(async (c) => {
    await q(`UPDATE expedientes SET estado = 'archivado', estado_previo = $2, fecha_finalizacion = coalesce(fecha_finalizacion, current_date), updated_at = now() WHERE id = $1`, [e.id, e.estado], c);
    await q(`UPDATE vencimientos SET completado = true WHERE expediente_id = $1`, [e.id], c);
    await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'cambio_estado', descripcion: 'Expediente archivado (se conserva toda la información)', datos: { de: e.estado, a: 'archivado' } });
  });
  await auditar(req, 'archivar', 'expediente', e.id);
  res.json({ ok: true });
}));

expedientesRouter.post('/:id/desarchivar', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  if (e.estado !== 'archivado') throw invalido('El expediente no está archivado');
  const nuevo = e.estado_previo && e.estado_previo !== 'archivado' ? e.estado_previo : 'en_tramitacion';
  await tx(async (c) => {
    const r = await q1(`UPDATE expedientes SET estado = $2, estado_previo = NULL, updated_at = now() WHERE id = $1 RETURNING *`, [e.id, nuevo], c);
    await sincronizarVencimientoExpediente(c, r);
    await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'cambio_estado', descripcion: `Expediente desarchivado (estado: ${nuevo.replace(/_/g, ' ')})`, datos: { de: 'archivado', a: nuevo } });
  });
  await auditar(req, 'desarchivar', 'expediente', e.id);
  res.json({ ok: true });
}));

expedientesRouter.delete('/:id', requiere('eliminar'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const rel = await q1<any>(`SELECT (SELECT count(*) FROM facturas WHERE expediente_id = $1)::int AS f,
    (SELECT count(*) FROM documentos WHERE expediente_id = $1)::int AS d, (SELECT count(*) FROM presentaciones_fiscales WHERE expediente_id = $1)::int AS p`, [e.id]);
  if (rel.f || rel.d || rel.p) throw new HttpError(409, 'El expediente tiene facturas, documentos o presentaciones vinculadas. Archívelo en lugar de eliminarlo.');
  if (!tiene(req.user, 'admin') && e.estado !== 'nuevo') throw prohibido('Solo se pueden eliminar expedientes en estado «nuevo». Archívelo.');
  await tx(async (c) => {
    await q('UPDATE comunicaciones SET expediente_id = NULL WHERE expediente_id = $1', [e.id], c);
    await q('UPDATE gastos SET expediente_id = NULL WHERE expediente_id = $1', [e.id], c);
    await q('DELETE FROM expedientes WHERE id = $1', [e.id], c);
    await actuacion(c, { cliente_id: e.cliente_id, usuario_id: req.user!.id, tipo: 'eliminacion', descripcion: `Expediente ${e.numero} eliminado` });
  });
  await auditar(req, 'eliminar', 'expediente', e.id, { numero: e.numero });
  res.json({ ok: true });
}));

// ---------- Actuaciones manuales en la línea temporal ----------
expedientesRouter.post('/:id/actuaciones', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const d = z.object({ tipo: z.enum(['actuacion', 'nota', 'llamada', 'presentacion', 'resolucion']).default('actuacion'), descripcion: txtReq(5000) }).parse(req.body);
  await actuacion(pool, { expediente_id: e.id, usuario_id: req.user!.id, tipo: d.tipo, descripcion: d.descripcion });
  await q('UPDATE expedientes SET updated_at = now() WHERE id = $1', [e.id]);
  res.status(201).json({ ok: true });
}));

// ---------- Documentación requerida ----------
const esquemaReq = z.object({
  nombre: txtReq(200),
  estado: z.enum(['pendiente', 'solicitado', 'recibido', 'revisado', 'no_aplica']).default('pendiente'),
  fecha_solicitud: fecha.optional(),
  fecha_recepcion: fecha.optional(),
  documento_id: id.optional(),
  observaciones: txt(1000),
});
expedientesRouter.post('/:id/documentos-requeridos', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const d = esquemaReq.parse(req.body);
  const r = await tx(async (c) => {
    const r = await insertar('documentos_requeridos', { ...d, expediente_id: e.id }, c);
    await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'documento', descripcion: `Documentación requerida añadida: ${d.nombre}` });
    return r;
  });
  res.status(201).json(r);
}));
expedientesRouter.put('/:id/documentos-requeridos/:rid', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const d = esquemaReq.partial().parse(req.body);
  if (d.estado === 'solicitado' && !d.fecha_solicitud) d.fecha_solicitud = hoyISO();
  if ((d.estado === 'recibido' || d.estado === 'revisado') && !d.fecha_recepcion) d.fecha_recepcion = hoyISO();
  await tx(async (c) => {
    const ok = await q1('SELECT * FROM documentos_requeridos WHERE id = $1 AND expediente_id = $2', [req.params.rid, e.id], c);
    if (!ok) throw noEncontrado('Documento requerido');
    const r = await actualizar<any>('documentos_requeridos', Number(req.params.rid), d, c, false);
    if (d.estado && d.estado !== r!.antes.estado) {
      await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'documento', descripcion: `Documentación «${r!.despues.nombre}»: ${d.estado.replace(/_/g, ' ')}` });
    }
    await revisarDocumentacionCompleta(c, e.id, req.user!.id);
  });
  res.json({ ok: true });
}));
expedientesRouter.delete('/:id/documentos-requeridos/:rid', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  await q('DELETE FROM documentos_requeridos WHERE id = $1 AND expediente_id = $2', [req.params.rid, e.id]);
  res.json({ ok: true });
}));

/** Solicitar al cliente la documentación pendiente: registra la comunicación y marca como «solicitado». */
expedientesRouter.post('/:id/solicitar-documentacion', requiere('escribir'), ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const pend = await q<any>(`SELECT * FROM documentos_requeridos WHERE expediente_id = $1 AND estado = 'pendiente'`, [e.id]);
  if (!pend.length) throw invalido('No hay documentación pendiente de solicitar');
  const contenido = `Para continuar con el expediente ${e.numero} (${e.asunto}) necesitamos la siguiente documentación:\n\n${pend.map((p) => `• ${p.nombre}`).join('\n')}\n\nPuede entregarla en el despacho o enviarla por los canales habituales.`;
  await tx(async (c) => {
    await q(`UPDATE documentos_requeridos SET estado = 'solicitado', fecha_solicitud = current_date WHERE expediente_id = $1 AND estado = 'pendiente'`, [e.id], c);
    await insertar('comunicaciones', { cliente_id: e.cliente_id, expediente_id: e.id, tipo: 'solicitud_documentacion', direccion: 'saliente',
      asunto: `Solicitud de documentación · ${e.numero}`, contenido, usuario_id: req.user!.id }, c);
    if (e.estado === 'nuevo' || e.estado === 'en_preparacion') {
      await q(`UPDATE expedientes SET estado = 'pendiente_documentacion', updated_at = now() WHERE id = $1`, [e.id], c);
      await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'cambio_estado', descripcion: `Estado: ${e.estado.replace(/_/g, ' ')} → pendiente documentacion`, datos: { de: e.estado, a: 'pendiente_documentacion' } });
    }
    await actuacion(c, { expediente_id: e.id, usuario_id: req.user!.id, tipo: 'comunicacion', descripcion: `Solicitud de documentación al cliente (${pend.length} documento/s)` });
  });
  res.json({ ok: true, texto: contenido });
}));

// ---------- Exportación a PDF ----------
expedientesRouter.get('/:id/pdf', ah(async (req, res) => {
  const e = await cargar(req, Number(req.params.id));
  const [historial, docs, reqs, tareas, colaboradores] = await Promise.all([
    q(`SELECT a.*, u.nombre AS usuario FROM actuaciones a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.expediente_id = $1 ORDER BY a.fecha`, [e.id]),
    q(`SELECT nombre, tipo_documento, version, created_at FROM documentos WHERE expediente_id = $1 AND es_ultima ORDER BY created_at`, [e.id]),
    q(`SELECT nombre, estado FROM documentos_requeridos WHERE expediente_id = $1 ORDER BY id`, [e.id]),
    q(`SELECT t.titulo, t.estado, t.fecha_limite, u.nombre AS responsable FROM tareas t LEFT JOIN usuarios u ON u.id = t.responsable_id WHERE t.expediente_id = $1 ORDER BY t.fecha_limite NULLS LAST`, [e.id]),
    q(`SELECT u.nombre FROM expediente_colaboradores x JOIN usuarios u ON u.id = x.usuario_id WHERE x.expediente_id = $1`, [e.id]),
  ]);
  await auditar(req, 'exportar', 'expediente', e.id, { formato: 'pdf' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${e.numero}.pdf"`);
  pdfExpediente(res, { e, historial, docs, reqs, tareas, colaboradores });
}));
