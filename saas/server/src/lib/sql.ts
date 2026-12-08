import { q, q1, type Db, pool } from '../db.js';

/** INSERT genérico con columnas whitelisted (las claves vienen de un esquema Zod). */
export async function insertar<T = any>(tabla: string, datos: Record<string, unknown>, db: Db = pool): Promise<T> {
  const cols = Object.keys(datos).filter((k) => datos[k] !== undefined);
  const vals = cols.map((k) => datos[k]);
  const sql = `INSERT INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`;
  return (await q1<T>(sql, vals, db))!;
}

/** UPDATE genérico; devuelve la fila anterior y la nueva para el histórico de cambios. */
export async function actualizar<T = any>(
  tabla: string, id: number, datos: Record<string, unknown>, db: Db = pool, conUpdatedAt = true,
): Promise<{ antes: T; despues: T } | null> {
  const antes = await q1<T>(`SELECT * FROM ${tabla} WHERE id = $1 FOR UPDATE`, [id], db);
  if (!antes) return null;
  const cols = Object.keys(datos).filter((k) => datos[k] !== undefined);
  if (!cols.length) return { antes, despues: antes };
  const sets = cols.map((k, i) => `${k} = $${i + 2}`);
  if (conUpdatedAt) sets.push('updated_at = now()');
  const despues = await q1<T>(`UPDATE ${tabla} SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, [id, ...cols.map((k) => datos[k])], db);
  return { antes, despues: despues! };
}

/** Lista de campos modificados entre dos filas (para la línea temporal). */
export function cambios(antes: any, despues: any, campos: string[]): { campo: string; de: unknown; a: unknown }[] {
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);
  return campos
    .filter((c) => JSON.stringify(norm(antes[c])) !== JSON.stringify(norm(despues[c])))
    .map((c) => ({ campo: c, de: antes[c] ?? null, a: despues[c] ?? null }));
}

export interface Paginacion { pagina: number; porPagina: number; offset: number }
export function paginacion(query: any, porDefecto = 25): Paginacion {
  const pagina = Math.max(1, Number(query.pagina) || 1);
  const porPagina = Math.min(500, Math.max(1, Number(query.por_pagina) || porDefecto));
  return { pagina, porPagina, offset: (pagina - 1) * porPagina };
}

/** Ejecuta un SELECT paginado devolviendo {datos, total, pagina, por_pagina}. */
export async function paginado(selectSql: string, where: string, params: unknown[], orden: string, p: Paginacion, db: Db = pool) {
  const total = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM (${selectSql} WHERE ${where}) t`, params, db);
  const datos = await q(`${selectSql} WHERE ${where} ORDER BY ${orden} LIMIT ${p.porPagina} OFFSET ${p.offset}`, params, db);
  return { datos, total: total?.n ?? 0, pagina: p.pagina, por_pagina: p.porPagina };
}

/** Ordenación segura a partir de una lista blanca. */
export function orden(query: any, permitidos: Record<string, string>, porDefecto: string): string {
  const campo = permitidos[String(query.orden ?? '')];
  if (!campo) return porDefecto;
  return `${campo} ${String(query.dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC'} NULLS LAST`;
}
