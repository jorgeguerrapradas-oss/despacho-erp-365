import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { q, q1 } from '../db.js';
import { config } from '../config.js';
import { sha256 } from './cifrado.js';
import { HttpError, prohibido } from './errores.js';

export type Rol = 'admin' | 'director' | 'responsable' | 'empleado' | 'consulta';
export interface UsuarioSesion {
  id: number; nombre: string; email: string; rol: Rol; departamento_id: number | null; cargo: string | null;
  sesion_id: string; debe_cambiar_password: boolean;
}

declare global {
  namespace Express { interface Request { user?: UsuarioSesion } }
}

export const COOKIE = 'despacho_sid';

export async function crearSesion(res: Response, req: Request, usuarioId: number) {
  const token = crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomUUID();
  await q(
    `INSERT INTO sesiones(id, token_hash, usuario_id, expira_at, ip, user_agent)
     VALUES ($1,$2,$3, now() + make_interval(hours => $4), $5, $6)`,
    [id, sha256(token), usuarioId, config.sessionMaxHours, req.ip, (req.headers['user-agent'] ?? '').slice(0, 300)]);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/',
    maxAge: config.sessionMaxHours * 3600 * 1000,
  });
  return id;
}

/** Valida la sesión: caduca por inactividad (cierre automático) y por duración máxima. */
export async function autenticar(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) throw new HttpError(401, 'Sesión no iniciada');
    const s = await q1<any>(
      `UPDATE sesiones s SET ultima_actividad = now()
       FROM usuarios u
       WHERE s.token_hash = $1 AND u.id = s.usuario_id AND NOT s.revocada AND u.activo
         AND s.expira_at > now()
         AND s.ultima_actividad > now() - make_interval(mins => $2)
       RETURNING s.id AS sesion_id, u.id, u.nombre, u.email, u.rol, u.departamento_id, u.cargo, u.debe_cambiar_password`,
      [sha256(token), config.sessionIdleMinutes]);
    if (!s) throw new HttpError(401, 'La sesión ha caducado. Vuelva a iniciar sesión.');
    req.user = s;
    next();
  } catch (e) { next(e); }
}

/** Protección CSRF: las peticiones que modifican datos deben llevar la cabecera X-Requested-With. */
export function antiCsrf(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'despacho') return next(new HttpError(403, 'Petición no permitida'));
  next();
}

// -------------------------------------------------------------------------
// Matriz de permisos por perfil
// -------------------------------------------------------------------------
export type Permiso =
  | 'escribir' | 'eliminar' | 'facturar' | 'ver_facturacion' | 'admin' | 'ver_auditoria'
  | 'ver_datos_bancarios' | 'configurar' | 'informes' | 'gestionar_usuarios';

const MATRIZ: Record<Rol, Permiso[]> = {
  admin: ['escribir', 'eliminar', 'facturar', 'ver_facturacion', 'admin', 'ver_auditoria', 'ver_datos_bancarios', 'configurar', 'informes', 'gestionar_usuarios'],
  director: ['escribir', 'eliminar', 'facturar', 'ver_facturacion', 'ver_auditoria', 'ver_datos_bancarios', 'configurar', 'informes'],
  responsable: ['escribir', 'eliminar', 'facturar', 'ver_facturacion', 'ver_datos_bancarios', 'informes'],
  empleado: ['escribir', 'ver_facturacion'],
  consulta: [],
};

export const permisosDe = (rol: Rol) => MATRIZ[rol] ?? [];
export const tiene = (u: UsuarioSesion | undefined, p: Permiso) => !!u && MATRIZ[u.rol]?.includes(p);

export const requiere = (...ps: Permiso[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (ps.every((p) => tiene(req.user, p))) return next();
  next(prohibido());
};

/** ¿Ve todos los departamentos? */
export const veTodo = (u: UsuarioSesion) => u.rol === 'admin' || u.rol === 'director' || u.departamento_id == null;

/**
 * Condición SQL de visibilidad de expedientes (permisos por departamento y por expediente).
 * - admin y director: todo.
 * - resto: expedientes de su departamento, o en los que es responsable/colaborador.
 * - expedientes restringidos: solo admin, director, responsable y colaboradores.
 */
export function filtroExpedientes(u: UsuarioSesion, alias: string, params: unknown[]): string {
  if (u.rol === 'admin' || u.rol === 'director') return 'TRUE';
  params.push(u.id);
  const pu = `$${params.length}`;
  const participa = `(${alias}.responsable_id = ${pu} OR EXISTS (SELECT 1 FROM expediente_colaboradores ec WHERE ec.expediente_id = ${alias}.id AND ec.usuario_id = ${pu}))`;
  let dep = 'TRUE';
  if (u.departamento_id != null) {
    params.push(u.departamento_id);
    dep = `${alias}.departamento_id = $${params.length}`;
  }
  return `((${dep} AND NOT ${alias}.restringido) OR ${participa})`;
}

/** Condición sobre departamento_id directo (tareas, vencimientos, facturas…). */
export function filtroDepartamento(u: UsuarioSesion, col: string, params: unknown[]): string {
  if (veTodo(u)) return 'TRUE';
  params.push(u.departamento_id);
  return `(${col} IS NULL OR ${col} = $${params.length})`;
}

export async function puedeVerExpediente(u: UsuarioSesion, expedienteId: number): Promise<boolean> {
  const params: unknown[] = [expedienteId];
  const f = filtroExpedientes(u, 'e', params);
  const r = await q1(`SELECT 1 FROM expedientes e WHERE e.id = $1 AND ${f}`, params);
  return !!r;
}

export async function exigirExpediente(u: UsuarioSesion, expedienteId: number | null | undefined) {
  if (expedienteId == null) return;
  if (!(await puedeVerExpediente(u, expedienteId))) throw prohibido('No tiene acceso a este expediente');
}

/** Política de contraseñas: mínimo 10 caracteres con mayúscula, minúscula y número (art. 32 RGPD). */
export function validarPassword(p: string): string | null {
  if (p.length < 10) return 'La contraseña debe tener al menos 10 caracteres';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'La contraseña debe incluir mayúsculas, minúsculas y números';
  return null;
}
