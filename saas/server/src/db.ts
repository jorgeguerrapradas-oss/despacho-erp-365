import pg from 'pg';
import { config } from './config.js';

// Devolver numeric y bigint como number, y fechas DATE como 'YYYY-MM-DD'
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 15 });

export type Db = pg.Pool | pg.PoolClient;

export async function q<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  const r = await db.query(text, params as any[]);
  return r.rows as T[];
}

export async function q1<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T | undefined> {
  const r = await db.query(text, params as any[]);
  return r.rows[0] as T | undefined;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/** Siguiente número de un contador, de forma atómica (sin huecos dentro de la transacción). */
export async function siguiente(clave: string, db: Db = pool): Promise<number> {
  const r = await q1<{ ultimo: number }>(
    `INSERT INTO contadores(clave, ultimo) VALUES ($1, 1)
     ON CONFLICT (clave) DO UPDATE SET ultimo = contadores.ultimo + 1
     RETURNING ultimo`, [clave], db);
  return r!.ultimo;
}
