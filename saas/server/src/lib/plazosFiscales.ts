/**
 * Plazos por defecto del calendario fiscal (configurables después en la aplicación).
 * - IVA (303): trimestres 1-20 de abril, julio y octubre; 4T hasta el 30 de enero; mensual hasta el 20
 *   del mes siguiente y diciembre hasta el 30 de enero (art. 71.4 RD 1624/1992, RIVA).
 * - Retenciones e ingresos a cuenta (111, 115, 123, 216): primeros 20 días naturales de abril, julio,
 *   octubre y ENERO; mensual, 20 primeros días de cada mes (art. 108.1 RD 439/2007, RIRPF).
 * - Pagos fraccionados IRPF (130, 131): 1-20 de abril, julio y octubre; 4T del 1 al 30 de enero (art. 111.1 RIRPF).
 * Si el último día es inhábil, el vencimiento se traslada al primer día hábil siguiente.
 */
export type Plazo = { periodo: string; mes: number; dia: number; anioMas: number };

const RETENCIONES = new Set(['111', '115', '123', '216', '117', '124', '126', '128', '230']);
const trimestral = (dia4T: number): Plazo[] => [
  { periodo: '1T', mes: 4, dia: 20, anioMas: 0 }, { periodo: '2T', mes: 7, dia: 20, anioMas: 0 },
  { periodo: '3T', mes: 10, dia: 20, anioMas: 0 }, { periodo: '4T', mes: 1, dia: dia4T, anioMas: 1 },
];
const mensual = (diaDic: number): Plazo[] => Array.from({ length: 12 }, (_, i) => ({ periodo: String(i + 1).padStart(2, '0'), mes: i === 11 ? 1 : i + 2, dia: i === 11 ? diaDic : 20, anioMas: i === 11 ? 1 : 0 }));
const ANUALES: Record<string, Plazo[]> = {
  '390': [{ periodo: '0A', mes: 1, dia: 30, anioMas: 1 }],
  '190': [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }], // art. 108.2 RIRPF (presentación telemática)
  '180': [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }],
  '347': [{ periodo: '0A', mes: 2, dia: 28, anioMas: 1 }],
  '100': [{ periodo: '0A', mes: 6, dia: 30, anioMas: 1 }],
  '200': [{ periodo: '0A', mes: 7, dia: 25, anioMas: 1 }],
  '202': [{ periodo: '1P', mes: 4, dia: 20, anioMas: 0 }, { periodo: '2P', mes: 10, dia: 20, anioMas: 0 }, { periodo: '3P', mes: 12, dia: 20, anioMas: 0 }],
};

export function plazosPorDefecto(modelo: string, periodicidad: string): Plazo[] {
  if (ANUALES[modelo]) return ANUALES[modelo];
  const ret = RETENCIONES.has(modelo);
  if (periodicidad === 'mensual') return mensual(ret ? 20 : 30);
  if (periodicidad === 'trimestral') return trimestral(ret ? 20 : 30);
  return [{ periodo: '0A', mes: 1, dia: 31, anioMas: 1 }];
}

/** Fecha base (antes de ajustar a día hábil) de un plazo para un ejercicio. */
export function fechaBase(p: Plazo, ejercicio: number): string {
  const anio = ejercicio + p.anioMas;
  const ultimo = new Date(Date.UTC(anio, p.mes, 0)).getUTCDate();
  return `${anio}-${String(p.mes).padStart(2, '0')}-${String(Math.min(p.dia, ultimo)).padStart(2, '0')}`;
}
