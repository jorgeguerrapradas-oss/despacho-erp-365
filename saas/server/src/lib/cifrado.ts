import crypto from 'node:crypto';
import { config } from '../config.js';

// AES-256-GCM para datos sensibles (art. 32.1.a RGPD: cifrado de datos personales)
export function cifrar(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', config.encryptionKey, iv);
  const enc = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}

export function descifrar(valor: string | null | undefined): string | null {
  if (!valor) return null;
  try {
    const [v, iv, tag, data] = valor.split(':');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', config.encryptionKey, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export const sha256 = (s: string | Buffer) => crypto.createHash('sha256').update(s).digest('hex');
export const ultimos4 = (s?: string | null) => (s ? s.replace(/\s/g, '').slice(-4) : null);
