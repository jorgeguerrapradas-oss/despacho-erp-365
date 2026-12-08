import type { Request } from 'express';
import { q, type Db, pool } from '../db.js';

/** Registro de accesos y modificaciones (art. 5.2 y 32 RGPD). Nunca guarda contraseñas ni IBAN. */
export async function auditar(
  req: Request | null, accion: string, entidad?: string | null, entidadId?: unknown,
  detalle?: unknown, usuarioId?: number | null, db: Db = pool,
) {
  try {
    await q(
      `INSERT INTO auditoria(usuario_id, accion, entidad, entidad_id, detalle, ip) VALUES ($1,$2,$3,$4,$5,$6)`,
      [usuarioId ?? req?.user?.id ?? null, accion, entidad ?? null, entidadId != null ? String(entidadId) : null,
        detalle ? JSON.stringify(limpiar(detalle)) : null, req?.ip ?? null], db);
  } catch (e) {
    console.error('No se pudo registrar auditoría', e);
  }
}

const SENSIBLES = /password|iban|naf|token/i;
function limpiar(o: any): any {
  if (!o || typeof o !== 'object') return o;
  if (Array.isArray(o)) return o.map(limpiar);
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, SENSIBLES.test(k) ? '***' : limpiar(v)]));
}

/** Registra una entrada en la línea temporal del expediente y/o cliente. */
export async function actuacion(
  db: Db, p: { expediente_id?: number | null; cliente_id?: number | null; usuario_id?: number | null; tipo: string; descripcion: string; datos?: unknown },
) {
  let clienteId = p.cliente_id ?? null;
  if (!clienteId && p.expediente_id) {
    const r = await q<{ cliente_id: number }>('SELECT cliente_id FROM expedientes WHERE id=$1', [p.expediente_id], db);
    clienteId = r[0]?.cliente_id ?? null;
  }
  await q(
    `INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, datos) VALUES ($1,$2,$3,$4,$5,$6)`,
    [p.expediente_id ?? null, clienteId, p.usuario_id ?? null, p.tipo, p.descripcion, p.datos ? JSON.stringify(p.datos) : null], db);
}

/** Crea una notificación interna (idempotente si se da clave). */
export async function notificar(
  db: Db, usuarioId: number, n: { titulo: string; mensaje?: string; enlace?: string; tipo?: 'info' | 'aviso' | 'critico'; clave?: string },
) {
  await q(
    `INSERT INTO notificaciones(usuario_id, tipo, titulo, mensaje, enlace, clave) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (usuario_id, clave) DO NOTHING`,
    [usuarioId, n.tipo ?? 'info', n.titulo, n.mensaje ?? null, n.enlace ?? null, n.clave ?? null], db);
}
