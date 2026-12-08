import { z } from 'zod';

// Cadenas: vacío → null; recorta espacios
export const txt = (max = 500) => z.preprocess(
  (v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v), z.string().max(max).nullable().optional());
export const txtReq = (max = 500) => z.string({ error: 'Campo obligatorio' }).trim().min(1, 'Campo obligatorio').max(max);
export const fecha = z.preprocess((v) => (v === '' ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida').nullable().optional());
export const fechaReq = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida');
export const num = z.preprocess((v) => (v === '' || v === null ? null : v === undefined ? undefined : Number(v)), z.number({ error: 'Número no válido' }).finite().nullable().optional());
export const importe = z.preprocess((v) => (v === '' || v == null ? 0 : Number(v)), z.number({ error: 'Importe no válido' }).finite().min(-99999999).max(99999999));
export const id = z.preprocess((v) => (v === '' || v === null ? null : v === undefined ? undefined : Number(v)), z.number().int().positive().nullable().optional());
export const idReq = z.preprocess((v) => Number(v), z.number({ error: 'Seleccione un valor' }).int().positive('Seleccione un valor'));
export const bool = z.preprocess((v) => v === true || v === 'true' || v === 1 || v === '1', z.boolean());
export const email = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.string().email('Correo electrónico no válido').nullable().optional());

export const PRIORIDADES = ['baja', 'media', 'alta', 'urgente'] as const;
export const ESTADOS_EXPEDIENTE = ['nuevo', 'en_preparacion', 'pendiente_documentacion', 'presentado', 'en_tramitacion',
  'subsanacion', 'resuelto', 'finalizado', 'archivado', 'bloqueado'] as const;

// ---------------------------------------------------------------------------
// Validación de identificadores españoles
// NIF/NIE: Orden de 10/02/1989 y RD 1065/2007 (arts. 18-21); CIF/NIF entidades: Orden EHA/451/2008
// ---------------------------------------------------------------------------
const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE';
export function validarDniNie(v: string): boolean {
  const s = v.toUpperCase().replace(/[\s-]/g, '');
  const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(s);
  if (!m) return false;
  const pref = { X: '0', Y: '1', Z: '2' }[m[1] as 'X' | 'Y' | 'Z'] ?? '';
  const n = Number(pref + m[2]);
  return LETRAS[n % 23] === m[3];
}
export function validarCif(v: string): boolean {
  const s = v.toUpperCase().replace(/[\s-]/g, '');
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(s);
  if (!m) return false;
  const d = m[2].split('').map(Number);
  let pares = 0, impares = 0;
  d.forEach((x, i) => {
    if (i % 2 === 0) { const y = x * 2; impares += Math.floor(y / 10) + (y % 10); } else pares += x;
  });
  const control = (10 - ((pares + impares) % 10)) % 10;
  const letra = 'JABCDEFGHI'[control];
  if ('PQRSNW'.includes(m[1])) return m[3] === letra;
  if ('ABEH'.includes(m[1])) return m[3] === String(control);
  return m[3] === String(control) || m[3] === letra;
}
export const validarNif = (v: string) => validarDniNie(v) || validarCif(v);

/** IBAN: ISO 13616 (mod 97). */
export function validarIban(v: string): boolean {
  const s = v.toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith('ES') && s.length !== 24) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let resto = 0;
  for (const ch of r) resto = (resto * 10 + Number(ch)) % 97;
  return resto === 1;
}

/** Matrícula española actual (0000BBB) o antigua provincial; se admiten también ciclomotores (C0000BBB). */
export const validarMatricula = (v: string) =>
  /^(\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}|C\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}|[A-Z]{1,2}\d{4}[A-Z]{0,2})$/.test(v.toUpperCase().replace(/[\s-]/g, ''));

/** VIN/bastidor: 17 caracteres sin I, O, Q (ISO 3779). */
export const validarBastidor = (v: string) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v.toUpperCase());

export const nifOpcional = z.preprocess(
  (v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.toUpperCase().replace(/[\s-]/g, '')) : v),
  z.string().nullable().optional().refine((v) => v == null || validarNif(v), 'DNI, NIE o CIF no válido (letra o dígito de control incorrecto)'));
