export const fFecha = (v: unknown): string => {
  if (!v) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  if (v instanceof Date || s.length > 10) {
    const d = new Date(s);
    return d.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
};
export const fEur = (v: unknown) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(v ?? 0));
export const fNum = (v: unknown, dec = 2) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(Number(v ?? 0));
export const etiqueta = (s: unknown) => (s == null ? '' : String(s).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));
