// Utilidades de fechas en formato ISO (YYYY-MM-DD), sin zonas horarias.
export const hoyISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta + 'T12:00:00Z') - Date.parse(desde + 'T12:00:00Z')) / 86400000);
}

const esFinDeSemana = (iso: string) => {
  const dow = new Date(iso + 'T12:00:00Z').getUTCDay();
  return dow === 0 || dow === 6;
};

/** Día inhábil: sábado, domingo o festivo configurado (art. 30.2 Ley 39/2015). */
export const esInhabil = (iso: string, festivos: Set<string>) => esFinDeSemana(iso) || festivos.has(iso);

/** Si el último día del plazo es inhábil, se prorroga al primer día hábil siguiente (art. 30.5 Ley 39/2015). */
export function ajustarAHabil(iso: string, festivos: Set<string>): string {
  let d = iso;
  while (esInhabil(d, festivos)) d = sumarDias(d, 1);
  return d;
}

/** Suma días hábiles excluyendo sábados, domingos y festivos (art. 30.2 Ley 39/2015). */
export function sumarDiasHabiles(iso: string, dias: number, festivos: Set<string>): string {
  let d = iso;
  let n = 0;
  while (n < dias) {
    d = sumarDias(d, 1);
    if (!esInhabil(d, festivos)) n++;
  }
  return d;
}

/** Suma meses con la regla del art. 30.4 Ley 39/2015 (si no hay día equivalente, último del mes). */
export function sumarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(d, ultimo));
  return base.toISOString().slice(0, 10);
}
