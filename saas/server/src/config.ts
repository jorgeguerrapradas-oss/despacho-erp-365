import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

const env = process.env;

function encryptionKey(): Buffer {
  const k = env.ENCRYPTION_KEY;
  if (k && /^[0-9a-f]{64}$/i.test(k)) return Buffer.from(k, 'hex');
  if (env.NODE_ENV === 'production') {
    throw new Error('ENCRYPTION_KEY (64 caracteres hex) es obligatoria en producción');
  }
  // Solo desarrollo: clave derivada fija para que los datos de demostración sean legibles.
  return crypto.createHash('sha256').update('despacho-dev-key-no-usar-en-produccion').digest();
}

export const config = {
  databaseUrl: env.DATABASE_URL ?? 'postgres://despacho:despacho_dev@localhost:5432/despacho',
  port: Number(env.PORT ?? 4000),
  encryptionKey: encryptionKey(),
  storageDir: path.resolve(env.STORAGE_DIR ?? './storage'),
  sessionIdleMinutes: Number(env.SESSION_IDLE_MINUTES ?? 30),
  sessionMaxHours: Number(env.SESSION_MAX_HOURS ?? 12),
  cookieSecure: env.COOKIE_SECURE === 'true',
  webOrigin: env.WEB_ORIGIN ?? 'http://localhost:5173',
  automationsCron: env.AUTOMATIONS_CRON !== 'false',
  maxUploadMb: Number(env.MAX_UPLOAD_MB ?? 25),
  production: env.NODE_ENV === 'production',
};
