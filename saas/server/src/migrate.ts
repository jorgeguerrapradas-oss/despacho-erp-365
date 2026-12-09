import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

export async function migrate(log = true) {
  await pool.query(`CREATE TABLE IF NOT EXISTS _migraciones (nombre text PRIMARY KEY, aplicada_at timestamptz DEFAULT now())`);
  const hechas = new Set((await pool.query('SELECT nombre FROM _migraciones')).rows.map((r) => r.nombre));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (hechas.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(sql);
      await c.query('INSERT INTO _migraciones(nombre) VALUES ($1)', [f]);
      await c.query('COMMIT');
      if (log) console.log(`✔ migración aplicada: ${f}`);
    } catch (e) {
      await c.query('ROLLBACK');
      throw new Error(`Error en ${f}: ${(e as Error).message}`);
    } finally {
      c.release();
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  migrate().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
