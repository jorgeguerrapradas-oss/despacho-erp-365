import { describe, expect, it } from 'vitest';
import { fechaBase, plazosPorDefecto } from '../src/lib/plazosFiscales.js';

describe('Plazos fiscales por defecto', () => {
  it('IVA 4T vence el 30 de enero (art. 71.4 RIVA)', () => {
    const p = plazosPorDefecto('303', 'trimestral').find((x) => x.periodo === '4T')!;
    expect(fechaBase(p, 2026)).toBe('2027-01-30');
  });
  it('Retenciones 4T vencen el 20 de enero (art. 108.1 RIRPF)', () => {
    const p = plazosPorDefecto('111', 'trimestral').find((x) => x.periodo === '4T')!;
    expect(fechaBase(p, 2026)).toBe('2027-01-20');
    const m = plazosPorDefecto('111', 'mensual').find((x) => x.periodo === '12')!;
    expect(fechaBase(m, 2026)).toBe('2027-01-20');
  });
  it('Pago fraccionado 130 4T vence el 30 de enero (art. 111.1 RIRPF)', () => {
    const p = plazosPorDefecto('130', 'trimestral').find((x) => x.periodo === '4T')!;
    expect(fechaBase(p, 2026)).toBe('2027-01-30');
  });
  it('Modelo 347 en febrero, ajustado al último día del mes', () => {
    expect(fechaBase(plazosPorDefecto('347', 'anual')[0], 2027)).toBe('2028-02-28');
  });
});
