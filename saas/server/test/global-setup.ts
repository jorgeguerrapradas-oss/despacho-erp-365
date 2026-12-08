import { execSync } from 'node:child_process';

// Carga los datos de demostración en la base de datos de pruebas antes de ejecutar la batería.
export default function () {
  execSync('npx tsx src/seed.ts', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://despacho:despacho_dev@localhost:5432/despacho_test', STORAGE_DIR: './storage-test' },
  });
}
