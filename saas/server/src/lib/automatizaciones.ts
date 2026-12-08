/**
 * Motor de automatizaciones del despacho.
 * - Reglas síncronas: se ejecutan dentro de la transacción del cambio (crear expediente, cambiar estado…).
 * - Tareas diarias: avisos de vencimientos, documentación pendiente, expedientes recurrentes, impagos, informes.
 */
import type { PoolClient } from 'pg';
import { pool, q, q1, siguiente, tx, type Db } from '../db.js';
import { actuacion, notificar } from './auditoria.js';
import { ajustarAHabil, diasEntre, hoyISO, sumarDias, sumarDiasHabiles } from './fechas.js';

async function festivosDb(db: Db): Promise<Set<string>> {
  const r = await q1<{ valor: string[] }>(`SELECT valor FROM configuracion WHERE clave = 'festivos'`, [], db);
  return new Set(r?.valor ?? []);
}

async function diasAvisoDefecto(db: Db): Promise<number[]> {
  const r = await q1<{ valor: { dias: number[] } }>(`SELECT valor FROM configuracion WHERE clave = 'avisos'`, [], db);
  return r?.valor?.dias ?? [30, 15, 7, 3, 1];
}

/** Número de expediente: <DEP>-<AÑO>-<00001>, correlativo por departamento y año. */
export async function numeroExpediente(db: Db, departamentoId: number, fechaApertura: string): Promise<string> {
  const dep = await q1<{ codigo: string }>('SELECT codigo FROM departamentos WHERE id = $1', [departamentoId], db);
  const anio = fechaApertura.slice(0, 4);
  const n = await siguiente(`exp-${dep!.codigo}-${anio}`, db);
  return `${dep!.codigo}-${anio}-${String(n).padStart(5, '0')}`;
}

/** Destinatarios por defecto de un aviso: responsable del expediente o responsables del departamento. */
async function destinatariosDepartamento(db: Db, departamentoId: number | null): Promise<number[]> {
  const r = await q<{ id: number }>(
    `SELECT id FROM usuarios WHERE activo AND (
       (rol = 'responsable' AND departamento_id = $1) OR ($1::int IS NULL AND rol IN ('director','admin')))`, [departamentoId], db);
  if (r.length) return r.map((x) => x.id);
  return (await q<{ id: number }>(`SELECT id FROM usuarios WHERE activo AND rol IN ('director','admin')`, [], db)).map((x) => x.id);
}

/** Crea o actualiza el vencimiento asociado a la fecha límite de un expediente. */
export async function sincronizarVencimientoExpediente(db: Db, e: any) {
  const clave = `exp:${e.id}`;
  const cerrado = ['finalizado', 'archivado', 'resuelto'].includes(e.estado);
  if (!e.fecha_limite) {
    await q('DELETE FROM vencimientos WHERE origen_clave = $1', [clave], db);
    return;
  }
  const v = await q1<{ id: number }>(
    `INSERT INTO vencimientos(titulo, tipo, fecha, departamento_id, cliente_id, expediente_id, critico, completado, origen, origen_clave, avisos_dias)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'expediente', $9, $10)
     ON CONFLICT (origen_clave) DO UPDATE SET titulo = EXCLUDED.titulo, tipo = EXCLUDED.tipo, fecha = EXCLUDED.fecha, departamento_id = EXCLUDED.departamento_id,
       critico = EXCLUDED.critico, completado = EXCLUDED.completado
     RETURNING id`,
    [`${e.numero} · ${e.asunto}`, e.estado === 'subsanacion' ? 'subsanacion' : 'expediente', e.fecha_limite, e.departamento_id, e.cliente_id, e.id,
      e.prioridad === 'urgente' || e.estado === 'subsanacion', cerrado, clave, await diasAvisoDefecto(db)], db);
  if (e.responsable_id && v) {
    await q(`DELETE FROM vencimiento_destinatarios WHERE vencimiento_id = $1`, [v.id], db);
    await q(`INSERT INTO vencimiento_destinatarios(vencimiento_id, usuario_id)
             SELECT $1::int, $2::int UNION SELECT $1::int, usuario_id FROM expediente_colaboradores WHERE expediente_id = $3 ON CONFLICT DO NOTHING`,
      [v.id, e.responsable_id, e.id], db);
  }
}

/** Reglas al crear un expediente: tareas y documentación según el tipo de trámite, aviso al responsable. */
export async function alCrearExpediente(c: PoolClient, e: any, usuarioId: number | null) {
  if (e.tipo_tramite_id) {
    const t = await q1<any>('SELECT * FROM tipos_tramite WHERE id = $1', [e.tipo_tramite_id], c);
    if (t) {
      const fest = await festivosDb(c);
      for (const [i, tp] of (t.tareas_plantilla as { titulo: string; dias: number }[]).entries()) {
        const limite = tp.dias ? ajustarAHabil(sumarDias(e.fecha_apertura, tp.dias), fest) : e.fecha_limite;
        await q(`INSERT INTO tareas(titulo, cliente_id, expediente_id, responsable_id, creado_por, fecha_limite, prioridad, orden, origen)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'automatica')`,
          [tp.titulo, e.cliente_id, e.id, e.responsable_id, usuarioId, limite, e.prioridad, i], c);
      }
      for (const nombre of t.documentos_requeridos as string[]) {
        await q(`INSERT INTO documentos_requeridos(expediente_id, nombre) VALUES ($1,$2)`, [e.id, nombre], c);
      }
      const n = (t.tareas_plantilla as unknown[]).length;
      const m = (t.documentos_requeridos as unknown[]).length;
      if (n || m) {
        await actuacion(c, { expediente_id: e.id, cliente_id: e.cliente_id, usuario_id: null, tipo: 'automatizacion',
          descripcion: `Automatización «${t.nombre}»: ${n} tarea(s) y ${m} documento(s) requerido(s) creados` });
      }
    }
  }
  await sincronizarVencimientoExpediente(c, e);
  if (e.responsable_id && e.responsable_id !== usuarioId) {
    await notificar(c, e.responsable_id, { titulo: `Nuevo expediente asignado: ${e.numero}`, mensaje: e.asunto, enlace: `/expedientes/${e.id}` });
  }
}

/** Reglas al cambiar el estado de un expediente. Devuelve campos adicionales a actualizar. */
export async function alCambiarEstado(c: PoolClient, e: any, de: string, a: string, usuarioId: number | null) {
  const extra: Record<string, unknown> = {};
  const hoy = hoyISO();
  if (a === 'presentado' && !e.fecha_presentacion) extra.fecha_presentacion = hoy;
  if (['finalizado', 'archivado'].includes(a) && !e.fecha_finalizacion) extra.fecha_finalizacion = hoy;
  if (a === 'subsanacion') {
    // Plazo general de subsanación: 10 días hábiles (art. 68.1 Ley 39/2015), desde el día siguiente a la notificación.
    const fest = await festivosDb(c);
    const base = e.fecha_notificacion ?? hoy;
    const limite = sumarDiasHabiles(base, 10, fest);
    await q(`INSERT INTO tareas(titulo, descripcion, cliente_id, expediente_id, responsable_id, creado_por, fecha_limite, prioridad, origen)
             VALUES ($1,$2,$3,$4,$5,$6,$7,'urgente','automatica')`,
      ['Preparar y presentar subsanación', 'Plazo general de 10 días hábiles (art. 68.1 Ley 39/2015). Verifique el plazo indicado en el requerimiento.',
        e.cliente_id, e.id, e.responsable_id, usuarioId, limite], c);
    await q(`INSERT INTO vencimientos(titulo, tipo, fecha, departamento_id, cliente_id, expediente_id, critico, origen, origen_clave)
             VALUES ($1,'subsanacion',$2,$3,$4,$5,true,'expediente',$6) ON CONFLICT (origen_clave) DO NOTHING`,
      [`Subsanación ${e.numero}`, limite, e.departamento_id, e.cliente_id, e.id, `subsanacion:${e.id}:${base}`], c);
    if (e.responsable_id) await notificar(c, e.responsable_id, { tipo: 'critico', titulo: `Requerimiento de subsanación en ${e.numero}`, mensaje: `Fecha límite estimada: ${limite}`, enlace: `/expedientes/${e.id}` });
  }
  if (a === 'resuelto') {
    await q(`INSERT INTO tareas(titulo, cliente_id, expediente_id, responsable_id, creado_por, fecha_limite, prioridad, origen)
             VALUES ('Comunicar la resolución al cliente', $1, $2, $3, $4, $5, 'alta', 'automatica')`,
      [e.cliente_id, e.id, e.responsable_id, usuarioId, sumarDias(hoy, 3)], c);
  }
  if (a === 'finalizado' && Number(e.honorarios) > 0) {
    const fact = await q1('SELECT 1 FROM facturas WHERE expediente_id = $1 LIMIT 1', [e.id], c);
    if (!fact) {
      for (const uid of await destinatariosFacturacion(c)) {
        await notificar(c, uid, { tipo: 'aviso', titulo: `Expediente ${e.numero} finalizado sin facturar`, mensaje: `Honorarios previstos: ${Number(e.honorarios).toFixed(2)} €`, enlace: `/expedientes/${e.id}`, clave: `sinfacturar:${e.id}` });
      }
    }
  }
  if (['subsanacion', 'resuelto', 'finalizado'].includes(a)) {
    await actuacion(c, { expediente_id: e.id, cliente_id: e.cliente_id, usuario_id: null, tipo: 'automatizacion', descripcion: `Reglas automáticas aplicadas por el cambio a «${a}»` });
  }
  return extra;
}

async function destinatariosFacturacion(db: Db) {
  return (await q<{ id: number }>(`SELECT id FROM usuarios WHERE activo AND rol IN ('director','admin')`, [], db)).map((x) => x.id);
}

/** Si toda la documentación requerida está recibida, avanza el expediente de «pendiente de documentación» a «en preparación». */
export async function revisarDocumentacionCompleta(c: PoolClient, expedienteId: number, usuarioId: number | null) {
  const e = await q1<any>('SELECT * FROM expedientes WHERE id = $1', [expedienteId], c);
  if (!e) return;
  const pend = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM documentos_requeridos WHERE expediente_id = $1 AND estado IN ('pendiente','solicitado')`, [expedienteId], c);
  if (pend!.n === 0 && e.estado === 'pendiente_documentacion') {
    await q(`UPDATE expedientes SET estado = 'en_preparacion', updated_at = now() WHERE id = $1`, [expedienteId], c);
    await actuacion(c, { expediente_id: expedienteId, usuario_id: null, tipo: 'cambio_estado',
      descripcion: 'Documentación completa: estado cambiado automáticamente a «En preparación»', datos: { de: e.estado, a: 'en_preparacion' } });
    if (e.responsable_id && e.responsable_id !== usuarioId) {
      await notificar(c, e.responsable_id, { titulo: `Documentación completa en ${e.numero}`, mensaje: 'Puede continuar con la preparación del trámite.', enlace: `/expedientes/${e.id}` });
    }
  }
}

// ===========================================================================
// Tareas diarias
// ===========================================================================

async function avisosVencimientos(db: Db) {
  const hoy = hoyISO();
  const filas = await q<any>(`SELECT v.*, e.responsable_id, e.numero FROM vencimientos v LEFT JOIN expedientes e ON e.id = v.expediente_id
    WHERE NOT v.completado AND v.fecha <= $1::date + 366`, [hoy], db);
  let n = 0;
  for (const v of filas) {
    const dias = diasEntre(hoy, v.fecha);
    let clave: string | null = null;
    if (dias < 0) clave = `venc:${v.id}:vencido`;
    else if (dias === 0) clave = `venc:${v.id}:hoy`;
    else if ((v.avisos_dias as number[]).includes(dias)) clave = `venc:${v.id}:${dias}`;
    if (!clave) continue;
    let dest = (await q<{ usuario_id: number }>('SELECT usuario_id FROM vencimiento_destinatarios WHERE vencimiento_id = $1', [v.id], db)).map((x) => x.usuario_id);
    if (!dest.length && v.responsable_id) dest = [v.responsable_id];
    if (!dest.length) dest = await destinatariosDepartamento(db, v.departamento_id);
    const texto = dias < 0 ? `Vencido hace ${-dias} día(s)` : dias === 0 ? 'Vence HOY' : `Vence en ${dias} día(s)`;
    for (const uid of dest) {
      await notificar(db, uid, { tipo: dias <= 3 || v.critico ? 'critico' : 'aviso', titulo: `${texto}: ${v.titulo}`, mensaje: `Fecha: ${v.fecha.split('-').reverse().join('/')}`,
        enlace: v.expediente_id ? `/expedientes/${v.expediente_id}` : '/calendario', clave });
      n++;
    }
  }
  return n;
}

async function avisosTareas(db: Db) {
  const hoy = hoyISO();
  let n = 0;
  const vencidas = await q<any>(`SELECT * FROM tareas WHERE estado <> 'completada' AND responsable_id IS NOT NULL AND fecha_limite IS NOT NULL AND fecha_limite <= $1`, [hoy], db);
  for (const t of vencidas) {
    await notificar(db, t.responsable_id, { tipo: t.fecha_limite < hoy ? 'critico' : 'aviso', titulo: `${t.fecha_limite < hoy ? 'Tarea vencida' : 'Tarea vence hoy'}: ${t.titulo}`,
      enlace: '/tareas', clave: `tarea:${t.id}:${t.fecha_limite < hoy ? 'vencida' : 'hoy'}` });
    n++;
  }
  const recordatorios = await q<any>(`SELECT * FROM tareas WHERE estado <> 'completada' AND recordatorio_at IS NOT NULL AND recordatorio_at <= now() AND responsable_id IS NOT NULL`, [], db);
  for (const t of recordatorios) {
    await notificar(db, t.responsable_id, { titulo: `Recordatorio: ${t.titulo}`, enlace: '/tareas', clave: `recordatorio:${t.id}:${t.recordatorio_at.toISOString?.() ?? t.recordatorio_at}` });
    n++;
  }
  return n;
}

async function avisosDocumentacionPendiente(db: Db) {
  const semana = hoyISO().slice(0, 4) + '-S' + Math.ceil((diasEntre(hoyISO().slice(0, 4) + '-01-01', hoyISO()) + 1) / 7);
  const filas = await q<any>(`SELECT e.id, e.numero, e.responsable_id, count(r.*)::int AS pendientes
    FROM documentos_requeridos r JOIN expedientes e ON e.id = r.expediente_id
    WHERE r.estado IN ('pendiente','solicitado') AND e.estado NOT IN ('finalizado','archivado','resuelto')
      AND coalesce(r.fecha_solicitud, e.fecha_apertura) <= current_date - 7 AND e.responsable_id IS NOT NULL
    GROUP BY e.id`, [], db);
  for (const f of filas) {
    await notificar(db, f.responsable_id, { tipo: 'aviso', titulo: `Documentación pendiente en ${f.numero}`, mensaje: `${f.pendientes} documento(s) sin recibir desde hace más de 7 días`,
      enlace: `/expedientes/${f.id}`, clave: `docpend:${f.id}:${semana}` });
  }
  return filas.length;
}

async function vencimientosDeContratosEItv(db: Db) {
  const lab = await q1<{ id: number }>(`SELECT id FROM departamentos WHERE codigo = 'LAB'`, [], db);
  const tra = await q1<{ id: number }>(`SELECT id FROM departamentos WHERE codigo = 'TRA'`, [], db);
  const contratos = await q<any>(`SELECT t.*, c.nombre AS empresa FROM trabajadores t JOIN clientes c ON c.id = t.empresa_id
    WHERE t.estado <> 'baja' AND t.fecha_fin_contrato IS NOT NULL AND t.fecha_fin_contrato >= current_date - 30`, [], db);
  for (const t of contratos) {
    await q(`INSERT INTO vencimientos(titulo, descripcion, tipo, fecha, departamento_id, cliente_id, trabajador_id, critico, origen, origen_clave)
             VALUES ($1,$2,'contrato',$3,$4,$5,$6,false,'contrato',$7) ON CONFLICT (origen_clave) DO NOTHING`,
      [`Fin de contrato: ${t.nombre} (${t.empresa})`,
        'Contratos de duración superior a un año: preaviso de 15 días (art. 49.1.c ET). Revisar prórroga, conversión o finiquito.',
        t.fecha_fin_contrato, lab?.id ?? null, t.empresa_id, t.id, `contrato:${t.id}:${t.fecha_fin_contrato}`], db);
  }
  const itv = await q<any>(`SELECT * FROM vehiculos WHERE fecha_itv IS NOT NULL AND fecha_itv >= current_date - 30`, [], db);
  for (const v of itv) {
    await q(`INSERT INTO vencimientos(titulo, tipo, fecha, departamento_id, cliente_id, vehiculo_id, origen, origen_clave)
             VALUES ($1,'itv',$2,$3,$4,$5,'itv',$6) ON CONFLICT (origen_clave) DO NOTHING`,
      [`ITV ${v.matricula} ${v.marca ?? ''} ${v.modelo ?? ''}`.trim(), v.fecha_itv, tra?.id ?? null, v.cliente_id, v.id, `itv:${v.id}:${v.fecha_itv}`], db);
  }
  return contratos.length + itv.length;
}

/**
 * Obligaciones fiscales periódicas: para cada periodo del calendario fiscal cuya fecha límite esté próxima,
 * crea el control de presentación y un expediente recurrente por cliente obligado.
 */
export async function generarObligacionesPeriodicas(diasAntelacion = 45, usuarioId: number | null = null, calendarioIds?: number[]) {
  const fis = await q1<{ id: number }>(`SELECT id FROM departamentos WHERE codigo = 'FIS'`);
  if (!fis) return 0;
  const cal = calendarioIds
    ? await q<any>(`SELECT k.*, o.modelo, o.nombre FROM calendario_fiscal k JOIN obligaciones_fiscales o ON o.id = k.obligacion_id WHERE k.id = ANY($1)`, [calendarioIds])
    : await q<any>(`SELECT k.*, o.modelo, o.nombre FROM calendario_fiscal k JOIN obligaciones_fiscales o ON o.id = k.obligacion_id
    WHERE o.activo AND k.fecha_limite BETWEEN current_date AND current_date + $1::int`, [diasAntelacion]);
  let creados = 0;
  for (const k of cal) {
    // Vencimiento general del calendario fiscal
    await q(`INSERT INTO vencimientos(titulo, descripcion, tipo, fecha, departamento_id, critico, origen, origen_clave)
             VALUES ($1,$2,'fiscal',$3,$4,false,'fiscal',$5) ON CONFLICT (origen_clave) DO UPDATE SET fecha = EXCLUDED.fecha`,
      [`Modelo ${k.modelo} · ${k.periodo} ${k.ejercicio}`, k.nombre, k.fecha_limite, fis.id, `fiscal:${k.id}`]);
    const obligados = await q<any>(`SELECT co.*, c.nombre AS cliente FROM cliente_obligaciones co JOIN clientes c ON c.id = co.cliente_id
      WHERE co.obligacion_id = $1 AND co.activo AND c.estado = 'activo'
        AND NOT EXISTS (SELECT 1 FROM presentaciones_fiscales p WHERE p.cliente_obligacion_id = co.id AND p.calendario_id = $2)`, [k.obligacion_id, k.id]);
    for (const co of obligados) {
      await tx(async (c) => {
        const apertura = hoyISO();
        const numero = await numeroExpediente(c, fis.id, apertura);
        const e = await q1<any>(`INSERT INTO expedientes(numero, cliente_id, departamento_id, asunto, descripcion, fecha_apertura, fecha_limite, responsable_id,
            prioridad, estado, modelo_tributario, ejercicio, periodo, administracion, organismo, origen, created_by)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'media','pendiente_documentacion',$9,$10,$11,'Estatal','Agencia Estatal de Administración Tributaria','recurrente',$12) RETURNING *`,
          [numero, co.cliente_id, fis.id, `Modelo ${k.modelo} · ${k.periodo} ${k.ejercicio}`, `${k.nombre}. Generado automáticamente desde el calendario fiscal.`,
            apertura, k.fecha_limite, co.responsable_id, k.modelo, k.ejercicio, k.periodo, usuarioId], c);
        await q(`INSERT INTO presentaciones_fiscales(cliente_obligacion_id, calendario_id, expediente_id) VALUES ($1,$2,$3)`, [co.id, k.id, e.id], c);
        const tipo = await q1<any>(`SELECT id FROM tipos_tramite WHERE codigo = $1`, [`FIS-${k.modelo}`], c);
        if (tipo) { await q('UPDATE expedientes SET tipo_tramite_id = $2 WHERE id = $1', [e.id, tipo.id], c); e.tipo_tramite_id = tipo.id; }
        await actuacion(c, { expediente_id: e.id, cliente_id: e.cliente_id, usuario_id: usuarioId, tipo: 'creacion', descripcion: `Expediente recurrente creado desde el calendario fiscal (modelo ${k.modelo})` });
        await alCrearExpediente(c, e, usuarioId);
      });
      creados++;
    }
  }
  return creados;
}

async function facturasImpagadas(db: Db) {
  const r = await q<any>(`UPDATE facturas SET estado = 'impagada', updated_at = now()
    WHERE estado IN ('emitida','cobro_parcial') AND fecha_vencimiento < current_date AND total - cobrado > 0.005 RETURNING id, numero_completo, total - cobrado AS pendiente`, [], db);
  for (const f of r) {
    for (const uid of await destinatariosFacturacion(db)) {
      await notificar(db, uid, { tipo: 'aviso', titulo: `Factura ${f.numero_completo} impagada`, mensaje: `Pendiente: ${Number(f.pendiente).toFixed(2)} €`, enlace: `/facturacion/facturas/${f.id}`, clave: `impago:${f.id}` });
    }
  }
  return r.length;
}

async function documentosCaducados(db: Db) {
  const r = await q<any>(`SELECT id, nombre, subido_por, expediente_id FROM documentos WHERE es_ultima AND fecha_caducidad IS NOT NULL AND fecha_caducidad <= current_date + 15 AND subido_por IS NOT NULL`, [], db);
  for (const d of r) {
    await notificar(db, d.subido_por, { tipo: 'aviso', titulo: `Documento caducado o próximo a caducar: ${d.nombre}`, enlace: d.expediente_id ? `/expedientes/${d.expediente_id}` : '/documentos', clave: `doccad:${d.id}` });
  }
  return r.length;
}

/** Informe semanal de actividad (lunes) para dirección. */
async function informeActividad(db: Db, forzar = false) {
  const hoy = hoyISO();
  if (!forzar && new Date(hoy + 'T12:00:00Z').getUTCDay() !== 1) return 0;
  const r = await q1<any>(`SELECT
    (SELECT count(*)::int FROM expedientes WHERE created_at >= now() - interval '7 days') AS nuevos,
    (SELECT count(*)::int FROM expedientes WHERE fecha_finalizacion >= current_date - 7) AS finalizados,
    (SELECT count(*)::int FROM expedientes WHERE fecha_limite < current_date AND estado NOT IN ('finalizado','archivado','resuelto')) AS fuera_plazo,
    (SELECT count(*)::int FROM tareas WHERE estado <> 'completada' AND fecha_limite < current_date) AS tareas_vencidas,
    (SELECT coalesce(sum(total),0) FROM facturas WHERE fecha_emision >= current_date - 7 AND estado <> 'borrador') AS facturado`, [], db);
  for (const uid of await destinatariosFacturacion(db)) {
    await notificar(db, uid, { titulo: 'Informe semanal de actividad',
      mensaje: `Nuevos: ${r.nuevos} · Finalizados: ${r.finalizados} · Fuera de plazo: ${r.fuera_plazo} · Tareas vencidas: ${r.tareas_vencidas} · Facturado: ${Number(r.facturado).toFixed(2)} €`,
      enlace: '/informes', clave: `informe:${hoy}` });
  }
  return 1;
}

async function limpiezaSesiones(db: Db) {
  const r = await q(`DELETE FROM sesiones WHERE expira_at < now() - interval '30 days' OR (revocada AND created_at < now() - interval '30 days') RETURNING id`, [], db);
  return r.length;
}

export async function ejecutarTareasDiarias(opciones: { forzarInforme?: boolean; usuarioId?: number | null } = {}) {
  const ej = await q1<{ id: number }>(`INSERT INTO ejecuciones_automatizacion(tarea) VALUES ('diaria') RETURNING id`);
  try {
    const resultado = {
      vencimientos_contratos_itv: await vencimientosDeContratosEItv(pool),
      expedientes_recurrentes: await generarObligacionesPeriodicas(45, opciones.usuarioId ?? null),
      avisos_vencimientos: await avisosVencimientos(pool),
      avisos_tareas: await avisosTareas(pool),
      avisos_documentacion: await avisosDocumentacionPendiente(pool),
      facturas_impagadas: await facturasImpagadas(pool),
      documentos_caducados: await documentosCaducados(pool),
      informe_actividad: await informeActividad(pool, opciones.forzarInforme),
      sesiones_purgadas: await limpiezaSesiones(pool),
    };
    await q(`UPDATE ejecuciones_automatizacion SET fin = now(), resultado = $2 WHERE id = $1`, [ej!.id, JSON.stringify(resultado)]);
    return resultado;
  } catch (e) {
    await q(`UPDATE ejecuciones_automatizacion SET fin = now(), error = $2 WHERE id = $1`, [ej!.id, (e as Error).message]);
    throw e;
  }
}
