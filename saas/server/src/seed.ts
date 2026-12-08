/**
 * Datos de demostración. TODOS los datos son ficticios (nombres, NIF, IBAN y matrículas generados).
 * Uso: npm run seed  (¡borra la base de datos indicada en DATABASE_URL!)
 */
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pool, q, q1, tx } from './db.js';
import { migrate } from './migrate.js';
import { config } from './config.js';
import { cifrar, ultimos4, sha256 } from './lib/cifrado.js';
import { alCrearExpediente, ejecutarTareasDiarias, numeroExpediente } from './lib/automatizaciones.js';
import { hoyISO, sumarDias } from './lib/fechas.js';

// PRNG determinista
let semilla = 20261208;
const rnd = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
const elegir = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const entero = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const dni = () => { const n = entero(10000000, 79999999); return `${n}${LETRAS[n % 23]}`; };
function cif(letra = 'B') {
  const d = String(entero(1000000, 9999999)).split('').map(Number);
  let s = 0;
  d.forEach((x, i) => { if (i % 2 === 0) { const y = x * 2; s += Math.floor(y / 10) + (y % 10); } else s += x; });
  return `${letra}${d.join('')}${(10 - (s % 10)) % 10}`;
}
function iban() {
  const ccc = `${entero(1000, 9999)}${entero(1000, 9999)}${entero(10, 99)}${entero(10000, 99999)}${entero(10000, 99999)}`;
  const num = BigInt(ccc + '142800'); // E=14, S=28, 00
  const control = String(98n - (num % 97n)).padStart(2, '0');
  return `ES${control}${ccc}`;
}
const LETRAS_MAT = 'BCDFGHJKLMNPRSTVWXYZ';
const matricula = () => `${entero(1000, 9999)}${Array.from({ length: 3 }, () => elegir(LETRAS_MAT.split(''))).join('')}`;
const vin = () => Array.from({ length: 17 }, () => elegir('ABCDEFGHJKLMNPRSTUVWXYZ0123456789'.split(''))).join('');

const hoy = hoyISO();
const dias = (n: number) => sumarDias(hoy, n);

async function reset() {
  await pool.query(`DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;`);
  await migrate(false);
  fs.rmSync(config.storageDir, { recursive: true, force: true });
  fs.mkdirSync(config.storageDir, { recursive: true });
}

async function main() {
  if (config.production) throw new Error('No se cargan datos de demostración en producción');
  console.log('Reiniciando base de datos…');
  await reset();

  // ---------- Departamentos ----------
  await q(`INSERT INTO departamentos(codigo, nombre, color, icono) VALUES
    ('LAB','Laboral','#2563eb','briefcase'), ('FIS','Fiscal y contable','#059669','calculator'),
    ('ADM','Gestión administrativa','#d97706','landmark'), ('TRA','Tráfico y vehículos','#dc2626','car')`);
  const dep = Object.fromEntries((await q<any>('SELECT id, codigo FROM departamentos')).map((d) => [d.codigo, d.id])) as Record<string, number>;

  // ---------- Configuración ----------
  const cfg: Record<string, unknown> = {
    despacho: { nombre: 'Asesoría Demo, S.L.', nif: 'B00000000', direccion: 'Calle Mayor, 1, 2.º', codigo_postal: '28013', localidad: 'Madrid', provincia: 'Madrid',
      telefono: '910 000 000', email: 'info@asesoria-demo.es', iban: 'ES00 0000 0000 0000 0000 0000', serie_facturas: 'F', dias_vencimiento_factura: 30, retencion_defecto: 15 },
    avisos: { dias: [30, 15, 7, 3, 1], critico_dias: 3 },
    conservacion: { anios_clientes_inactivos: 6, anios_facturas: 6, anios_blanqueo: 10, anios_auditoria: 2 },
    // Fiestas nacionales 2026-2027 (Resoluciones de la Dirección General de Trabajo). Añada autonómicas y locales.
    festivos: ['2026-01-01', '2026-01-06', '2026-04-03', '2026-05-01', '2026-08-15', '2026-10-12', '2026-11-01', '2026-12-08', '2026-12-25',
      '2027-01-01', '2027-01-06', '2027-03-26', '2027-05-01', '2027-08-15', '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25'],
  };
  for (const [k, v] of Object.entries(cfg)) await q('INSERT INTO configuracion VALUES ($1,$2)', [k, JSON.stringify(v)]);

  // ---------- Usuarios (contraseña de demostración común) ----------
  const hash = await bcrypt.hash('Despacho2026!', 10);
  const usuarios: [string, string, string | null, string, string][] = [
    ['admin@despacho.demo', 'Administración del sistema', null, 'Administrador', 'admin'],
    ['direccion@despacho.demo', 'Lucía Martín Ortega', null, 'Directora del despacho', 'director'],
    ['laboral@despacho.demo', 'Carlos Ruiz Navarro', 'LAB', 'Responsable laboral', 'responsable'],
    ['laboral2@despacho.demo', 'Marta Gil Romero', 'LAB', 'Técnica laboral', 'empleado'],
    ['fiscal@despacho.demo', 'Javier López Serrano', 'FIS', 'Responsable fiscal y contable', 'responsable'],
    ['fiscal2@despacho.demo', 'Elena Castro Vidal', 'FIS', 'Técnica contable', 'empleado'],
    ['admin.tramites@despacho.demo', 'Pablo Moreno Iglesias', 'ADM', 'Responsable administrativo', 'responsable'],
    ['trafico@despacho.demo', 'Sara Delgado Ramos', 'TRA', 'Gestora de tráfico', 'responsable'],
    ['trafico2@despacho.demo', 'Andrés Prieto Molina', 'TRA', 'Auxiliar de tráfico', 'empleado'],
    ['consulta@despacho.demo', 'Usuario de consulta', null, 'Auditoría interna', 'consulta'],
  ];
  for (const [email, nombre, d, cargo, rol] of usuarios) {
    await q(`INSERT INTO usuarios(email, password_hash, nombre, departamento_id, cargo, rol) VALUES ($1,$2,$3,$4,$5,$6)`, [email, hash, nombre, d ? dep[d] : null, cargo, rol]);
  }
  const U = Object.fromEntries((await q<any>('SELECT id, email FROM usuarios')).map((u) => [u.email.split('@')[0], u.id])) as Record<string, number>;

  // ---------- Tipos de trámite (automatizaciones) ----------
  type TT = [string, string, string, number | null, boolean, string, [string, number][], string[], number | null];
  const tipos: TT[] = [
    // LABORAL
    ['LAB', 'LAB-ALTA', 'Alta de trabajador en Seguridad Social', 1, false, 'Alta previa al inicio de la prestación de servicios (art. 32.3.1.º RD 84/1996). Comunicación del contrato al SEPE en 10 días (art. 8.3 ET).',
      [['Solicitar documentación al cliente', 0], ['Tramitar alta en Sistema RED', 0], ['Comunicar contrato en Contrat@', 7], ['Enviar copia básica a la representación legal', 9]],
      ['DNI/NIE del trabajador', 'Nº de afiliación a la Seguridad Social', 'Datos bancarios del trabajador', 'Condiciones del contrato (jornada, salario, categoría)', 'Modelo 145 IRPF'], 45],
    ['LAB', 'LAB-BAJA', 'Baja de trabajador', 6, false, 'Baja en los 6 días naturales siguientes al cese (art. 32.3.2.º RD 84/1996, redacción vigente desde 01/08/2026). Propuesta de liquidación (art. 49.2 ET).',
      [['Tramitar baja en Sistema RED', 2], ['Calcular finiquito', 2], ['Emitir certificado de empresa', 5]], ['Carta de baja voluntaria o comunicación de cese'], 40],
    ['LAB', 'LAB-VAR', 'Variación de datos de trabajador', 6, false, 'Variaciones en los 6 días naturales siguientes (art. 32.3.2.º RD 84/1996).', [['Comunicar variación en Sistema RED', 2]], [], 20],
    ['LAB', 'LAB-CONTRATO', 'Contrato laboral / prórroga', 10, false, 'Comunicación al SEPE en los 10 días siguientes a la concertación o prórroga (art. 8.3 ET).',
      [['Redactar contrato', 1], ['Firma del contrato', 3], ['Comunicar en Contrat@', 8]], ['Datos del trabajador', 'Condiciones pactadas'], 40],
    ['LAB', 'LAB-NOMINAS', 'Nóminas mensuales', null, false, 'Recibo individual de salarios (art. 29 ET y Orden ESS/2098/2014).', [['Recopilar incidencias del mes', 0], ['Calcular nóminas', 3], ['Enviar nóminas al cliente', 5]], ['Incidencias del mes'], null],
    ['LAB', 'LAB-SSSS', 'Seguros sociales (liquidación de cotizaciones)', null, false, 'Ingreso de cuotas en el mes siguiente al de devengo (art. 56 RD 1415/2004, Reglamento General de Recaudación).', [['Revisar borradores de liquidación (SLD)', 0], ['Confirmar liquidación', 5]], [], null],
    ['LAB', 'LAB-FINIQUITO', 'Finiquito', 3, false, 'Propuesta de documento de liquidación con la comunicación de extinción (art. 49.2 ET).', [['Calcular finiquito', 1], ['Firma del finiquito', 3]], ['Fecha de cese', 'Vacaciones disfrutadas'], 35],
    ['LAB', 'LAB-DESPIDO', 'Despido', 3, false, 'Comunicación escrita con hechos y fecha de efectos (art. 55.1 ET). Plazo de impugnación del trabajador: 20 días hábiles (art. 59.3 ET).',
      [['Redactar carta de despido', 1], ['Calcular indemnización y finiquito', 2], ['Tramitar baja y certificado de empresa', 5]], ['Hechos y causas del despido', 'Documentación de soporte'], 120],
    ['LAB', 'LAB-IT', 'Incapacidad temporal', 3, false, 'Prestación por IT (arts. 169 y ss. LGSS; RD 625/2014 sobre gestión y control de la IT).', [['Comprobar partes recibidos de la Seguridad Social', 1], ['Aplicar IT en nómina', 5]], ['Parte de baja'], 25],
    ['LAB', 'LAB-VACACIONES', 'Vacaciones, permisos y licencias', null, false, 'Vacaciones (art. 38 ET) y permisos retribuidos (art. 37 ET), conforme al convenio aplicable.', [['Registrar periodo en calendario', 0]], [], null],
    ['LAB', 'LAB-CERTEMP', 'Certificado de empresa', 10, false, 'Entrega del certificado de empresa a la finalización de la relación laboral (art. 298.c) LGSS).', [['Emitir certificado en Certific@2', 2]], [], 20],
    ['LAB', 'LAB-INSPECCION', 'Inspección de Trabajo', 15, true, 'Actuaciones de la ITSS (Ley 23/2015). Alegaciones frente al acta de infracción: 15 días hábiles (art. 17.1 RD 928/1998).',
      [['Analizar requerimiento', 1], ['Preparar documentación', 5], ['Comparecencia / alegaciones', 12]], ['Requerimiento de la ITSS', 'Documentación requerida'], 250],
    ['LAB', 'LAB-PRL', 'Prevención de riesgos laborales', null, false, 'Obligaciones preventivas del empresario (Ley 31/1995 de PRL).', [['Revisar concierto con servicio de prevención', 5]], ['Evaluación de riesgos vigente'], null],
    ['LAB', 'LAB-PRESTACION', 'Prestaciones de Seguridad Social', 30, false, 'Solicitudes de prestaciones ante el INSS/SEPE (RDLeg 8/2015, LGSS).', [['Preparar solicitud', 3], ['Presentar solicitud', 5]], ['DNI', 'Certificado de empresa'], 60],
    // FISCAL
    ['FIS', 'FIS-303', 'Modelo 303 · IVA trimestral', null, false, 'Autoliquidación de IVA: 1-20 abril, julio, octubre y hasta 30 de enero (art. 71.4 RD 1624/1992).',
      [['Recibir facturas emitidas y recibidas', 0], ['Contabilizar y revisar', 10], ['Presentar modelo', 15]], ['Facturas emitidas del periodo', 'Facturas recibidas del periodo'], 60],
    ['FIS', 'FIS-111', 'Modelo 111 · Retenciones trabajo y profesionales', null, false, 'Declaración e ingreso de retenciones: arts. 108 RD 439/2007 (RIRPF).', [['Revisar nóminas y facturas con retención', 5], ['Presentar modelo', 15]], ['Resumen de nóminas', 'Facturas de profesionales'], 30],
    ['FIS', 'FIS-115', 'Modelo 115 · Retenciones de arrendamientos', null, false, 'Retenciones sobre arrendamientos de inmuebles urbanos (art. 101.8 LIRPF; art. 108 RIRPF).', [['Presentar modelo', 15]], ['Recibos de alquiler'], 20],
    ['FIS', 'FIS-130', 'Modelo 130 · Pago fraccionado IRPF', null, false, 'Pago fraccionado en estimación directa del 20 % (art. 101.11 LIRPF; art. 110 RIRPF).', [['Calcular rendimiento acumulado', 8], ['Presentar modelo', 15]], ['Libro de ingresos y gastos'], 35],
    ['FIS', 'FIS-100', 'Modelo 100 · Renta anual', null, false, 'Declaración anual del IRPF (art. 97 LIRPF y Orden anual de modelos y plazos).', [['Solicitar datos fiscales', 0], ['Preparar borrador', 20], ['Revisar con el cliente', 30], ['Presentar declaración', 40]],
      ['Datos fiscales AEAT', 'Certificados de rendimientos', 'Justificantes de deducciones'], 90],
    ['FIS', 'FIS-200', 'Modelo 200 · Impuesto sobre Sociedades', null, false, '25 días naturales siguientes a los 6 meses posteriores a la conclusión del periodo impositivo (art. 124.1 Ley 27/2014).',
      [['Cierre contable', 15], ['Cálculo del impuesto', 30], ['Presentar modelo', 40]], ['Balance de sumas y saldos', 'Cuentas anuales formuladas'], 450],
    ['FIS', 'FIS-202', 'Modelo 202 · Pagos fraccionados IS', null, false, 'Pagos fraccionados del IS en abril, octubre y diciembre (art. 40 Ley 27/2014).', [['Calcular pago fraccionado', 5], ['Presentar modelo', 15]], [], 40],
    ['FIS', 'FIS-390', 'Modelo 390 · Resumen anual IVA', null, false, 'Declaración resumen anual de IVA (art. 71.7 RD 1624/1992).', [['Cuadrar con autoliquidaciones', 10], ['Presentar modelo', 20]], [], 40],
    ['FIS', 'FIS-347', 'Modelo 347 · Operaciones con terceros', null, false, 'Declaración anual de operaciones con terceros superiores a 3.005,06 € (arts. 31 a 35 RD 1065/2007).', [['Revisar operaciones', 10], ['Presentar modelo', 20]], [], 40],
    ['FIS', 'FIS-CONTA', 'Contabilidad y libros', null, false, 'Contabilidad ordenada (arts. 25 a 30 Código de Comercio). Legalización telemática de libros en 4 meses desde el cierre (art. 18 Ley 14/2013).', [['Contabilizar periodo', 20]], ['Extractos bancarios', 'Facturas'], null],
    ['FIS', 'FIS-CIERRE', 'Cierre fiscal y cuentas anuales', 90, false, 'Formulación en 3 meses (art. 253 LSC), aprobación en 6 meses (art. 164 LSC) y depósito en 1 mes (art. 279 LSC).',
      [['Cierre contable', 30], ['Formular cuentas anuales', 85], ['Depositar en el Registro Mercantil', 210]], ['Inventario', 'Extractos a 31/12'], 300],
    ['FIS', 'FIS-REQ', 'Requerimiento de Hacienda', 10, true, 'Plazo para atender requerimientos: el indicado en el propio requerimiento, con carácter general 10 días hábiles (art. 55 y 87.4 RD 1065/2007).',
      [['Analizar requerimiento', 1], ['Recopilar documentación', 5], ['Contestar requerimiento', 9]], ['Requerimiento recibido', 'Documentación solicitada'], 150],
    ['FIS', 'FIS-APLAZ', 'Aplazamiento / fraccionamiento', 10, false, 'Solicitud de aplazamiento o fraccionamiento de deudas (art. 65 LGT; arts. 44 a 54 RD 939/2005).', [['Preparar solicitud', 3], ['Presentar solicitud', 5]], ['Deuda a aplazar', 'Propuesta de plazos'], 60],
    ['FIS', 'FIS-CERT', 'Certificado tributario', 20, false, 'Expedición de certificados tributarios en el plazo máximo de 20 días (art. 73 RD 1065/2007).', [['Solicitar certificado', 1]], [], 20],
    ['FIS', 'FIS-RECURSO', 'Recurso o reclamación tributaria', 30, false, 'Recurso de reposición: 1 mes (art. 223.1 LGT). Reclamación económico-administrativa: 1 mes (art. 235.1 LGT).',
      [['Analizar acto impugnable', 2], ['Redactar recurso', 15], ['Presentar recurso', 25]], ['Acto administrativo notificado'], 200],
    // ADMINISTRATIVO
    ['ADM', 'ADM-SOLICITUD', 'Solicitud administrativa', null, false, 'Si la norma no fija plazo, la Administración debe resolver en 3 meses (art. 21.3 Ley 39/2015).', [['Preparar solicitud', 3], ['Presentar en registro', 5]], ['DNI del solicitante', 'Documentación específica del procedimiento'], 60],
    ['ADM', 'ADM-LICENCIA', 'Licencia municipal', null, false, 'Licencias y declaraciones responsables según la ordenanza municipal y art. 84 Ley 7/1985 (LBRL).', [['Revisar ordenanza aplicable', 2], ['Preparar memoria / proyecto', 10], ['Presentar solicitud', 15]], ['Proyecto técnico o memoria', 'Justificante de tasas'], 150],
    ['ADM', 'ADM-SUBVENCION', 'Subvención', null, false, 'Ley 38/2003 General de Subvenciones y bases reguladoras de cada convocatoria. Justificación en el plazo de las bases (art. 30 LGS).', [['Revisar bases', 2], ['Preparar solicitud', 10], ['Presentar solicitud', 14]],
      ['Certificados de estar al corriente (AEAT y TGSS)', 'Memoria del proyecto'], 200],
    ['ADM', 'ADM-PADRON', 'Empadronamiento', 5, false, 'Inscripción padronal (arts. 15 a 17 Ley 7/1985 LBRL; RD 1690/1986).', [['Pedir cita', 0], ['Presentar solicitud', 3]], ['DNI/NIE', 'Título de ocupación de la vivienda'], 30],
    ['ADM', 'ADM-EXTRANJERIA', 'Extranjería (autorizaciones de residencia y trabajo)', null, false, 'LO 4/2000 y Reglamento aprobado por RD 1155/2024 (vigente desde el 20/05/2025).', [['Revisar requisitos', 2], ['Reunir documentación', 15], ['Presentar solicitud', 20]],
      ['Pasaporte completo', 'Certificado de antecedentes penales', 'Medios económicos / contrato'], 250],
    ['ADM', 'ADM-ALEGACIONES', 'Alegaciones', 10, true, 'Trámite de audiencia: entre 10 y 15 días hábiles (art. 82.2 Ley 39/2015).', [['Analizar expediente', 2], ['Redactar alegaciones', 6], ['Presentar alegaciones', 9]], ['Notificación recibida'], 120],
    ['ADM', 'ADM-RECURSO', 'Recurso administrativo (alzada / reposición)', 30, false, 'Plazo de 1 mes si el acto es expreso (arts. 122.1 y 124.1 Ley 39/2015).', [['Analizar resolución', 2], ['Redactar recurso', 15], ['Presentar recurso', 25]], ['Resolución recurrida'], 180],
    ['ADM', 'ADM-REQ', 'Requerimiento de subsanación', 10, true, 'Subsanación en 10 días hábiles (art. 68.1 Ley 39/2015).', [['Analizar requerimiento', 1], ['Aportar documentación', 8]], ['Requerimiento recibido'], 60],
    ['ADM', 'ADM-CERT', 'Certificados (antecedentes, nacimiento, etc.)', 10, false, 'Solicitud de certificados ante el organismo competente.', [['Solicitar certificado', 1]], ['DNI/NIE'], 25],
    ['ADM', 'ADM-REGISTRO', 'Registro de documentos', 3, false, 'Presentación en registros electrónicos (art. 16 Ley 39/2015).', [['Presentar en registro electrónico', 1]], ['Documento a registrar'], 15],
    // TRÁFICO
    ['TRA', 'TRA-TRANSF', 'Transferencia de vehículo', 30, false, 'Notificación del transmitente en 10 días; el adquirente solicita el cambio en 30 días (art. 32.1 y 3 RD 2822/1998, RGV).',
      [['Comprobar cargas e informe DGT', 0], ['Liquidar ITP (modelo 620 o autonómico)', 5], ['Presentar transferencia en DGT', 10]],
      ['Permiso de circulación', 'Ficha técnica con ITV en vigor', 'Contrato de compraventa', 'DNI comprador y vendedor', 'Justificante del impuesto (ITP)'], 90],
    ['TRA', 'TRA-MATRIC', 'Matriculación', 15, false, 'Matriculación ordinaria (arts. 25 y ss. RD 2822/1998, RGV).', [['Liquidar impuesto de matriculación (modelo 576)', 2], ['Pagar IVTM', 2], ['Solicitar matrícula', 5]],
      ['Ficha técnica / tarjeta ITV', 'Factura de compra', 'Justificante de impuestos'], 120],
    ['TRA', 'TRA-BAJATEMP', 'Baja temporal', 5, false, 'Baja temporal voluntaria (art. 36 RD 2822/1998).', [['Presentar baja en DGT', 2]], ['Permiso de circulación', 'DNI del titular'], 50],
    ['TRA', 'TRA-BAJADEF', 'Baja definitiva', 10, false, 'Baja definitiva mediante CAT (art. 35 RD 2822/1998; RD 265/2021 de vehículos al final de su vida útil).', [['Coordinar entrega en CAT', 3], ['Verificar baja en DGT', 8]], ['Certificado de destrucción'], 50],
    ['TRA', 'TRA-INFORME', 'Informe de vehículo', 2, false, 'Informe del Registro de Vehículos de la DGT.', [['Solicitar informe', 0]], [], 15],
    ['TRA', 'TRA-DUPPC', 'Duplicado de permiso de circulación', 5, false, 'Duplicados por extravío, deterioro o sustracción (RD 2822/1998, RGV).', [['Solicitar duplicado', 1]], ['Denuncia (si sustracción)', 'DNI'], 40],
    ['TRA', 'TRA-DUPFT', 'Duplicado de ficha técnica', 10, false, 'Duplicado de la tarjeta de inspección técnica (RD 2822/1998, RGV; RD 920/2017).', [['Solicitar en ITV / DGT', 2]], ['DNI', 'Permiso de circulación'], 50],
    ['TRA', 'TRA-CANJE', 'Canje de permiso de conducir', 30, false, 'Canje de permisos extranjeros (arts. 15 y ss. RD 818/2009, Reglamento General de Conductores).', [['Verificar convenio de canje', 1], ['Pedir cita y presentar', 10]], ['Permiso extranjero', 'Certificado médico', 'NIE / TIE'], 70],
    ['TRA', 'TRA-RENOV', 'Renovación de permiso de conducir', 15, false, 'Prórroga de vigencia (art. 12 RD 818/2009) previo informe de aptitud psicofísica.', [['Concertar reconocimiento médico', 2], ['Tramitar renovación', 5]], ['Certificado médico', 'Fotografía'], 35],
    ['TRA', 'TRA-DOMICILIO', 'Cambio de domicilio', 5, false, 'Comunicación de cambio de domicilio a efectos del Registro de Vehículos y de Conductores (RD 2822/1998; RD 818/2009).', [['Comunicar cambio en DGT', 1]], ['Certificado de empadronamiento'], 20],
    ['TRA', 'TRA-NOTVENTA', 'Notificación de venta', 10, false, 'El transmitente notifica en 10 días desde la transmisión (art. 32.1 RD 2822/1998).', [['Presentar notificación en DGT', 2]], ['Contrato de compraventa', 'DNI del vendedor'], 30],
    ['TRA', 'TRA-REHAB', 'Rehabilitación de vehículo', 30, false, 'Rehabilitación tras baja (RD 2822/1998, RGV).', [['Inspección ITV', 10], ['Solicitar rehabilitación', 15]], ['Informe ITV favorable'], 120],
    ['TRA', 'TRA-DISTINTIVO', 'Distintivo ambiental', 5, false, 'Clasificación ambiental de vehículos (Anexo II RD 2822/1998, RGV).', [['Solicitar distintivo', 1]], [], 15],
    ['TRA', 'TRA-MULTA', 'Recurso de multa de tráfico', 20, false, 'Alegaciones en 20 días naturales desde la notificación de la denuncia (art. 95.1 RDLeg 6/2015); recurso de reposición en 1 mes (art. 96).',
      [['Analizar denuncia', 1], ['Redactar alegaciones', 10], ['Presentar alegaciones', 17]], ['Notificación de la denuncia'], 60],
    ['TRA', 'TRA-ITV', 'Trámites relacionados con ITV', 10, false, 'Inspección técnica de vehículos (RD 920/2017).', [['Concertar cita ITV', 2]], [], 20],
  ];
  for (const [d, codigo, nombre, plazo, habiles, base, tareas, docs, hon] of tipos) {
    await q(`INSERT INTO tipos_tramite(departamento_id, codigo, nombre, plazo_dias, plazo_habiles, base_legal, tareas_plantilla, documentos_requeridos, honorarios_defecto)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [dep[d], codigo, nombre, plazo, habiles, base, JSON.stringify(tareas.map(([titulo, dias]) => ({ titulo, dias }))), JSON.stringify(docs), hon]);
  }
  const T = Object.fromEntries((await q<any>('SELECT id, codigo FROM tipos_tramite')).map((t) => [t.codigo, t.id])) as Record<string, number>;

  // ---------- Conceptos de facturación ----------
  const conceptos: [string, string, number, number, boolean, boolean, string | null][] = [
    ['IGUALA-LAB', 'Iguala mensual asesoría laboral', 90, 21, true, false, 'LAB'], ['NOMINA', 'Confección de nómina (por trabajador)', 12, 21, true, false, 'LAB'],
    ['ALTA-SS', 'Alta / baja en Seguridad Social', 25, 21, true, false, 'LAB'], ['DESPIDO', 'Tramitación de despido', 150, 21, true, false, 'LAB'],
    ['IGUALA-FIS', 'Iguala mensual asesoría fiscal y contable', 120, 21, true, false, 'FIS'], ['RENTA', 'Declaración de la renta', 75, 21, true, false, 'FIS'],
    ['IS', 'Impuesto sobre Sociedades y cuentas anuales', 450, 21, true, false, 'FIS'], ['REQ-AEAT', 'Contestación a requerimiento de la AEAT', 150, 21, true, false, 'FIS'],
    ['TRAMITE-ADM', 'Tramitación administrativa', 80, 21, true, false, 'ADM'], ['EXTRANJERIA', 'Expediente de extranjería', 250, 21, true, false, 'ADM'],
    ['TRANSF', 'Gestión de transferencia de vehículo', 90, 21, true, false, 'TRA'], ['MATRIC', 'Gestión de matriculación', 120, 21, true, false, 'TRA'],
    ['TASA-DGT', 'Tasa DGT (suplido)', 55.7, 0, false, true, 'TRA'], ['ITP', 'Impuesto de transmisiones (suplido)', 0, 0, false, true, 'TRA'],
    ['TASA-GEN', 'Tasas administrativas (suplido)', 0, 0, false, true, null],
  ];
  for (const [codigo, descripcion, precio, iva, ret, sup, d] of conceptos) {
    await q(`INSERT INTO conceptos_facturacion(codigo, descripcion, precio, iva_pct, aplica_retencion, es_suplido, departamento_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [codigo, descripcion, precio, iva, ret, sup, d ? dep[d] : null]);
  }

  // ---------- Obligaciones fiscales ----------
  const obls: [string, string, string, string][] = [
    ['303', 'IVA. Autoliquidación', 'trimestral', 'Art. 164.Uno.6.º Ley 37/1992; art. 71 RD 1624/1992'],
    ['111', 'Retenciones e ingresos a cuenta (trabajo y actividades)', 'trimestral', 'Art. 108 RD 439/2007'],
    ['115', 'Retenciones de arrendamientos urbanos', 'trimestral', 'Art. 108 RD 439/2007'],
    ['130', 'Pago fraccionado IRPF (estimación directa)', 'trimestral', 'Art. 99 Ley 35/2006; arts. 109 y 110 RD 439/2007'],
    ['202', 'Pago fraccionado Impuesto sobre Sociedades', 'anual', 'Art. 40 Ley 27/2014'],
    ['390', 'IVA. Declaración resumen anual', 'anual', 'Art. 71.7 RD 1624/1992'],
    ['190', 'Resumen anual de retenciones', 'anual', 'Art. 108.3 RD 439/2007'],
    ['347', 'Declaración anual de operaciones con terceros', 'anual', 'Arts. 31 a 35 RD 1065/2007'],
    ['100', 'IRPF. Declaración anual', 'anual', 'Art. 97 Ley 35/2006'],
    ['200', 'Impuesto sobre Sociedades', 'anual', 'Art. 124 Ley 27/2014'],
  ];
  for (const [m, n, p, b] of obls) await q(`INSERT INTO obligaciones_fiscales(modelo, nombre, periodicidad, base_legal) VALUES ($1,$2,$3,$4)`, [m, n, p, b]);

  // ---------- Clientes ----------
  const nombres = ['María', 'José', 'Antonio', 'Carmen', 'Francisco', 'Laura', 'Manuel', 'Isabel', 'David', 'Ana', 'Jorge', 'Pilar', 'Raúl', 'Cristina', 'Miguel', 'Rosa'];
  const apellidos = ['García', 'Fernández', 'González', 'Rodríguez', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Martín', 'Jiménez', 'Hernández', 'Díaz', 'Moreno', 'Álvarez', 'Romero', 'Navarro', 'Torres'];
  const empresas = ['Construcciones Ebro', 'Talleres Mecánicos Sierra', 'Panadería La Espiga', 'Transportes Levante', 'Clínica Dental Sonrisa', 'Restaurante El Olivo',
    'Distribuciones Andaluzas', 'Asesores Técnicos del Norte', 'Ferretería Industrial Centro', 'Hostal Plaza Mayor', 'Electricidad Rayo', 'Inmobiliaria Horizonte'];
  const localidades: [string, string, string][] = [['Madrid', 'Madrid', '28'], ['Getafe', 'Madrid', '28'], ['Alcalá de Henares', 'Madrid', '28'], ['Toledo', 'Toledo', '45'],
    ['Guadalajara', 'Guadalajara', '19'], ['Valencia', 'Valencia', '46'], ['Sevilla', 'Sevilla', '41'], ['Zaragoza', 'Zaragoza', '50']];
  const calles = ['Calle de Alcalá', 'Avenida de la Constitución', 'Calle Real', 'Paseo de la Castellana', 'Calle del Sol', 'Avenida de Europa', 'Calle Mayor', 'Plaza de España'];
  const clientes: any[] = [];
  let numCli = 0;
  async function crearCliente(tipo: string, nombre: string, nif: string, estado = 'activo', altaDias = -entero(30, 900)) {
    const [loc, prov, cp] = elegir(localidades);
    const iv = tipo === 'particular' && rnd() < 0.5 ? null : iban();
    numCli++;
    const c = await q1<any>(`INSERT INTO clientes(codigo, tipo, nombre, nif, direccion, codigo_postal, localidad, provincia, telefono, email, persona_contacto, iban_cifrado, iban_ultimos,
        titular_cuenta, observaciones, fecha_alta, estado, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [`CLI-${String(numCli).padStart(5, '0')}`, tipo, nombre, nif, `${elegir(calles)}, ${entero(1, 180)}`, `${cp}${String(entero(1, 99)).padStart(3, '0')}`, loc, prov,
        `6${entero(10, 99)} ${entero(100, 999)} ${entero(100, 999)}`, `${nombre.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}${numCli}@ejemplo.test`,
        tipo === 'empresa' || tipo === 'entidad' ? `${elegir(nombres)} ${elegir(apellidos)}` : null, cifrar(iv), ultimos4(iv), iv ? nombre : null,
        rnd() < 0.3 ? 'Cliente preferente. Prefiere comunicaciones por correo electrónico.' : null, dias(altaDias), estado, U['direccion']]);
    await q(`INSERT INTO actuaciones(cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,'creacion',$3,$4)`, [c.id, U['direccion'], `Alta del cliente ${c.codigo} · ${c.nombre}`, c.fecha_alta]);
    await q(`INSERT INTO consentimientos(cliente_id, finalidad, otorgado, fecha, medio, usuario_id) VALUES ($1,'Envío de comunicaciones comerciales del despacho', $2, $3, 'Hoja de encargo firmada', $4)`,
      [c.id, rnd() < 0.7, c.fecha_alta, U['direccion']]);
    clientes.push(c);
    return c;
  }
  for (const e of empresas) await crearCliente('empresa', `${e}, S.L.`, cif('B'));
  for (let i = 0; i < 8; i++) await crearCliente('autonomo', `${elegir(nombres)} ${elegir(apellidos)} ${elegir(apellidos)}`, dni());
  for (let i = 0; i < 10; i++) await crearCliente('particular', `${elegir(nombres)} ${elegir(apellidos)} ${elegir(apellidos)}`, dni());
  await crearCliente('entidad', 'Asociación Cultural Amigos del Barrio', cif('G'));
  await crearCliente('entidad', 'Comunidad de Propietarios Calle Real 12', cif('H'));
  await crearCliente('empresa', 'Nuevas Tecnologías Delta, S.L.', cif('B'), 'potencial', -5);
  await crearCliente('particular', `${elegir(nombres)} ${elegir(apellidos)} ${elegir(apellidos)}`, dni(), 'inactivo', -2900);
  await q(`UPDATE clientes SET fecha_baja = $1 WHERE estado = 'inactivo'`, [dias(-2600)]);
  await q(`INSERT INTO contadores VALUES ('cliente', $1)`, [numCli]);
  const empresasCli = clientes.filter((c) => c.tipo === 'empresa' && c.estado === 'activo');
  const autonomos = clientes.filter((c) => c.tipo === 'autonomo');
  const particulares = clientes.filter((c) => c.tipo === 'particular' && c.estado === 'activo');

  // ---------- Trabajadores ----------
  const puestos = ['Administrativo/a', 'Oficial de primera', 'Peón', 'Camarero/a', 'Dependiente/a', 'Conductor/a', 'Técnico/a', 'Recepcionista', 'Cocinero/a'];
  const contratos: [string, string][] = [['Indefinido a tiempo completo', '100'], ['Indefinido a tiempo parcial', '200'], ['Fijo discontinuo', '300'], ['Duración determinada por circunstancias de la producción', '402'], ['Formativo para la obtención de práctica profesional', '420']];
  const trabajadores: any[] = [];
  for (const emp of empresasCli.slice(0, 9)) {
    const n = entero(2, 6);
    for (let i = 0; i < n; i++) {
      const [tc, cod] = elegir(contratos);
      const temporal = cod.startsWith('4');
      const naf = `28${entero(1000000000, 9999999999)}`;
      const alta = dias(-entero(30, 1500));
      const t = await q1<any>(`INSERT INTO trabajadores(empresa_id, nombre, nif, naf_cifrado, naf_ultimos, fecha_nacimiento, puesto, grupo_cotizacion, tipo_contrato, codigo_contrato,
          jornada, convenio, fecha_alta, fecha_fin_contrato, estado) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [emp.id, `${elegir(nombres)} ${elegir(apellidos)} ${elegir(apellidos)}`, dni(), cifrar(naf), ultimos4(naf), dias(-entero(7000, 20000)), elegir(puestos), String(entero(1, 10)),
          tc, cod, cod === '200' ? 'Parcial 50 %' : 'Completa', 'Convenio colectivo provincial del sector', alta, temporal ? dias(entero(-5, 75)) : null, rnd() < 0.08 ? 'it' : 'alta']);
      trabajadores.push(t);
    }
  }

  // ---------- Vehículos ----------
  const marcas: [string, string[]][] = [['Seat', ['Ibiza', 'León', 'Arona']], ['Renault', ['Clio', 'Megane', 'Kangoo']], ['Volkswagen', ['Golf', 'Polo', 'Transporter']], ['Toyota', ['Corolla', 'Yaris', 'C-HR']], ['Ford', ['Focus', 'Transit', 'Kuga']], ['Peugeot', ['208', '308', 'Partner']]];
  const vehiculos: any[] = [];
  for (let i = 0; i < 16; i++) {
    const [marca, modelos] = elegir(marcas);
    const cli = i < 12 ? elegir([...particulares, ...autonomos, ...empresasCli]) : null;
    const v = await q1<any>(`INSERT INTO vehiculos(matricula, marca, modelo, bastidor, fecha_primera_matriculacion, tipo_vehiculo, cliente_id, titular_actual, titular_anterior, fecha_itv, distintivo_ambiental)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [matricula(), marca, elegir(modelos), vin(), dias(-entero(400, 5000)), elegir(['Turismo', 'Turismo', 'Furgoneta', 'Motocicleta']), cli?.id ?? null, cli?.nombre ?? `${elegir(nombres)} ${elegir(apellidos)}`,
        rnd() < 0.5 ? `${elegir(nombres)} ${elegir(apellidos)}` : null, dias(entero(-10, 300)), elegir(['C', 'B', 'ECO', 'C', 'SIN'])]);
    vehiculos.push(v);
  }

  // ---------- Calendario fiscal 2026 y 2027 ----------
  // (misma lógica que POST /fiscal/calendario/generar)
  const fest = new Set(cfg.festivos as string[]);
  const { ajustarAHabil } = await import('./lib/fechas.js');
  const plazos: Record<string, [string, number, number, number][]> = {
    trimestral: [['1T', 4, 20, 0], ['2T', 7, 20, 0], ['3T', 10, 20, 0], ['4T', 1, 30, 1]],
    '202': [['1P', 4, 20, 0], ['2P', 10, 20, 0], ['3P', 12, 20, 0]], '390': [['0A', 1, 30, 1]], '190': [['0A', 1, 31, 1]], '347': [['0A', 2, 28, 1]], '100': [['0A', 6, 30, 1]], '200': [['0A', 7, 25, 1]],
  };
  for (const ej of [2025, 2026, 2027]) {
    for (const o of await q<any>('SELECT * FROM obligaciones_fiscales')) {
      for (const [per, mes, dia, mas] of plazos[o.modelo] ?? plazos.trimestral) {
        const base = `${ej + mas}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        await q(`INSERT INTO calendario_fiscal(obligacion_id, ejercicio, periodo, fecha_inicio, fecha_limite) VALUES ($1,$2,$3,$4,$5)`, [o.id, ej, per, `${base.slice(0, 8)}01`, ajustarAHabil(base, fest)]);
      }
    }
  }
  const O = Object.fromEntries((await q<any>('SELECT id, modelo FROM obligaciones_fiscales')).map((o) => [o.modelo, o.id])) as Record<string, number>;
  for (const c of [...empresasCli, ...autonomos]) {
    const mods = c.tipo === 'empresa' ? ['303', '111', '200', '202', '390', '347'] : ['303', '130', '100', '390'];
    if (rnd() < 0.3) mods.push('115');
    for (const m of mods) {
      await q(`INSERT INTO cliente_obligaciones(cliente_id, obligacion_id, responsable_id) VALUES ($1,$2,$3)`, [c.id, O[m], rnd() < 0.5 ? U['fiscal'] : U['fiscal2']]);
    }
  }

  // ---------- Expedientes ----------
  const responsables: Record<string, number[]> = { LAB: [U['laboral'], U['laboral2']], FIS: [U['fiscal'], U['fiscal2']], ADM: [U['admin.tramites']], TRA: [U['trafico'], U['trafico2']] };
  const ESTADOS = ['nuevo', 'en_preparacion', 'pendiente_documentacion', 'presentado', 'en_tramitacion', 'subsanacion', 'resuelto', 'finalizado', 'finalizado', 'finalizado', 'bloqueado'];
  const PRIOR = ['baja', 'media', 'media', 'media', 'alta', 'urgente'];
  const plan: [string, string, () => any, (c: any) => string][] = [
    ['LAB', 'LAB-ALTA', () => elegir(empresasCli), (c) => `Alta de nuevo trabajador en ${c.nombre}`],
    ['LAB', 'LAB-BAJA', () => elegir(empresasCli), () => 'Baja voluntaria de trabajador'],
    ['LAB', 'LAB-CONTRATO', () => elegir(empresasCli), () => 'Prórroga de contrato temporal'],
    ['LAB', 'LAB-DESPIDO', () => elegir(empresasCli), () => 'Despido disciplinario'],
    ['LAB', 'LAB-IT', () => elegir(empresasCli), () => 'Gestión de baja médica'],
    ['LAB', 'LAB-INSPECCION', () => elegir(empresasCli), () => 'Requerimiento de la Inspección de Trabajo: registro de jornada'],
    ['LAB', 'LAB-NOMINAS', () => elegir(empresasCli), () => 'Nóminas del mes'],
    ['LAB', 'LAB-CERTEMP', () => elegir(empresasCli), () => 'Certificado de empresa para prestación por desempleo'],
    ['FIS', 'FIS-REQ', () => elegir([...empresasCli, ...autonomos]), () => 'Requerimiento de información IVA'],
    ['FIS', 'FIS-APLAZ', () => elegir([...empresasCli, ...autonomos]), () => 'Aplazamiento de deuda tributaria'],
    ['FIS', 'FIS-CIERRE', () => elegir(empresasCli), () => 'Cierre contable y cuentas anuales'],
    ['FIS', 'FIS-100', () => elegir([...particulares, ...autonomos]), () => 'Declaración de la renta'],
    ['FIS', 'FIS-RECURSO', () => elegir([...empresasCli, ...autonomos]), () => 'Recurso de reposición contra liquidación provisional'],
    ['FIS', 'FIS-CERT', () => elegir(empresasCli), () => 'Certificado de estar al corriente de obligaciones tributarias'],
    ['ADM', 'ADM-EXTRANJERIA', () => elegir(particulares), () => 'Autorización de residencia por arraigo'],
    ['ADM', 'ADM-LICENCIA', () => elegir(empresasCli), () => 'Licencia de actividad para nuevo local'],
    ['ADM', 'ADM-SUBVENCION', () => elegir([...empresasCli, ...autonomos]), () => 'Subvención para digitalización de pymes'],
    ['ADM', 'ADM-PADRON', () => elegir(particulares), () => 'Alta en el padrón municipal'],
    ['ADM', 'ADM-RECURSO', () => elegir(clientes.filter((c) => c.estado === 'activo')), () => 'Recurso de alzada contra resolución desestimatoria'],
    ['ADM', 'ADM-ALEGACIONES', () => elegir(clientes.filter((c) => c.estado === 'activo')), () => 'Alegaciones a propuesta de resolución'],
    ['TRA', 'TRA-TRANSF', () => elegir([...particulares, ...autonomos]), () => 'Transferencia de vehículo usado'],
    ['TRA', 'TRA-MATRIC', () => elegir(empresasCli), () => 'Matriculación de furgoneta nueva'],
    ['TRA', 'TRA-BAJADEF', () => elegir(particulares), () => 'Baja definitiva por desguace'],
    ['TRA', 'TRA-MULTA', () => elegir([...particulares, ...autonomos]), () => 'Alegaciones a denuncia por exceso de velocidad'],
    ['TRA', 'TRA-CANJE', () => elegir(particulares), () => 'Canje de permiso de conducir extranjero'],
    ['TRA', 'TRA-RENOV', () => elegir(particulares), () => 'Renovación del permiso de conducir'],
    ['TRA', 'TRA-DISTINTIVO', () => elegir([...particulares, ...empresasCli]), () => 'Solicitud de distintivo ambiental'],
  ];
  const expedientes: any[] = [];
  for (let i = 0; i < 95; i++) {
    const [d, tcod, cliF, asuntoF] = plan[i % plan.length];
    const cli = cliF();
    const tipo = await q1<any>('SELECT * FROM tipos_tramite WHERE id = $1', [T[tcod]]);
    const apertura = dias(-entero(0, 330));
    let estado = elegir(ESTADOS);
    if (sumarDias(apertura, 20) > hoy && ['finalizado', 'resuelto'].includes(estado)) estado = 'en_tramitacion';
    const plazo = tipo.plazo_dias ?? entero(15, 60);
    const limite = ajustarAHabil(sumarDias(apertura, plazo + entero(0, 20)), fest);
    const finalizado = ['finalizado', 'resuelto'].includes(estado);
    const veh = d === 'TRA' ? (vehiculos.find((v) => v.cliente_id === cli.id) ?? elegir(vehiculos)) : null;
    const trab = d === 'LAB' ? trabajadores.find((t) => t.empresa_id === cli.id) ?? null : null;
    const e = await tx(async (c) => {
      const numero = await numeroExpediente(c, dep[d], apertura);
      const resp = elegir(responsables[d]);
      const e = await q1<any>(`INSERT INTO expedientes(numero, cliente_id, departamento_id, tipo_tramite_id, asunto, descripcion, fecha_apertura, fecha_limite, responsable_id, prioridad, estado,
          coste, honorarios, fecha_finalizacion, vehiculo_id, trabajador_id, administracion, organismo, numero_registro, fecha_presentacion, proximas_acciones, origen, created_by, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'manual',$22,$7::date + time '09:30') RETURNING *`,
        [numero, cli.id, dep[d], tipo.id, asuntoF(cli), `${tipo.nombre}. ${tipo.base_legal}`, apertura, limite, resp, elegir(PRIOR), estado,
          d === 'TRA' ? 55.7 : d === 'ADM' ? entero(0, 40) : 0, tipo.honorarios_defecto ?? entero(30, 200), finalizado ? sumarDias(apertura, entero(5, Math.max(6, plazo + 10))) : null,
          veh?.id ?? null, trab?.id ?? null,
          { LAB: 'Seguridad Social / SEPE', FIS: 'Estatal', ADM: elegir(['Local', 'Autonómica', 'Estatal']), TRA: 'Estatal' }[d],
          { LAB: 'Tesorería General de la Seguridad Social', FIS: 'Agencia Estatal de Administración Tributaria', ADM: elegir(['Ayuntamiento', 'Oficina de Extranjería', 'Consejería de Economía']), TRA: 'Jefatura Provincial de Tráfico' }[d],
          ['presentado', 'en_tramitacion', 'subsanacion', 'resuelto', 'finalizado'].includes(estado) ? `REG-${entero(100000, 999999)}` : null,
          ['presentado', 'en_tramitacion', 'subsanacion', 'resuelto', 'finalizado'].includes(estado) ? sumarDias(apertura, entero(1, 10)) : null,
          finalizado ? null : elegir(['Llamar al cliente para confirmar datos', 'Revisar documentación recibida', 'Presentar en sede electrónica', 'Esperar resolución del organismo']),
          resp]);
      await q(`INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,$3,'creacion',$4,$5)`, [e.id, cli.id, resp, `Apertura del expediente ${numero}`, `${apertura} 09:30`], c);
      await alCrearExpediente(c, e, resp);
      // Coherencia de tareas y documentación con el estado
      if (finalizado || ['presentado', 'en_tramitacion', 'resuelto'].includes(estado)) {
        await q(`UPDATE tareas SET estado = 'completada', completada_at = $2::date + time '12:00' WHERE expediente_id = $1`, [e.id, sumarDias(apertura, entero(1, 12))], c);
        await q(`UPDATE documentos_requeridos SET estado = 'recibido', fecha_recepcion = $2 WHERE expediente_id = $1`, [e.id, sumarDias(apertura, entero(1, 6))], c);
      } else if (estado === 'en_preparacion') {
        await q(`UPDATE documentos_requeridos SET estado = 'recibido', fecha_recepcion = $2 WHERE expediente_id = $1`, [e.id, sumarDias(apertura, 2)], c);
        await q(`UPDATE tareas SET estado = 'en_curso' WHERE id = (SELECT min(id) FROM tareas WHERE expediente_id = $1)`, [e.id], c);
      } else if (estado === 'pendiente_documentacion') {
        await q(`UPDATE documentos_requeridos SET estado = 'solicitado', fecha_solicitud = $2 WHERE expediente_id = $1 AND id % 2 = 0`, [e.id, sumarDias(apertura, 1)], c);
        await q(`UPDATE documentos_requeridos SET estado = 'recibido', fecha_recepcion = $2 WHERE expediente_id = $1 AND id % 2 = 1`, [e.id, sumarDias(apertura, 3)], c);
      }
      const hitos: [string, string, number][] = [];
      if (['presentado', 'en_tramitacion', 'subsanacion', 'resuelto', 'finalizado'].includes(estado)) hitos.push(['cambio_estado', 'Estado: en preparacion → presentado', 3]);
      if (['en_tramitacion', 'subsanacion', 'resuelto', 'finalizado'].includes(estado)) hitos.push(['cambio_estado', 'Estado: presentado → en tramitacion', 6]);
      if (estado === 'subsanacion') hitos.push(['cambio_estado', 'Estado: en tramitacion → subsanacion', 9]);
      if (finalizado) hitos.push(['cambio_estado', `Estado: en tramitacion → ${estado}`, 12]);
      for (const [tipoA, desc, n] of hitos) {
        const f = sumarDias(apertura, n);
        if (f <= hoy) await q(`INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,$3,$4,$5,$6)`, [e.id, cli.id, resp, tipoA, desc, `${f} 11:00`], c);
      }
      if (finalizado || estado === 'bloqueado') await q(`UPDATE vencimientos SET completado = $2 WHERE expediente_id = $1`, [e.id, finalizado], c);
      if (rnd() < 0.3) await q(`INSERT INTO expediente_colaboradores VALUES ($1,$2) ON CONFLICT DO NOTHING`, [e.id, elegir(Object.values(responsables).flat())], c);
      return e;
    });
    expedientes.push(e);
  }

  // Expedientes fiscales recurrentes del periodo en curso (automatización real)
  const { generarObligacionesPeriodicas } = await import('./lib/automatizaciones.js');
  await generarObligacionesPeriodicas(60, U['fiscal']);
  // Simular avance en parte de las presentaciones
  const pres = await q<any>('SELECT id, expediente_id FROM presentaciones_fiscales');
  for (const p of pres) {
    const r = rnd();
    const estado = r < 0.3 ? 'pendiente_documentacion' : r < 0.55 ? 'documentacion_recibida' : r < 0.75 ? 'revisada' : 'presentada';
    if (estado === 'pendiente_documentacion') continue;
    await q(`UPDATE presentaciones_fiscales SET estado = $2::text, fecha_recepcion = $3, fecha_revision = CASE WHEN $2::text IN ('revisada','presentada') THEN $3::date + 2 END,
      fecha_presentacion = CASE WHEN $2::text = 'presentada' THEN $3::date + 4 END, resultado = CASE WHEN $2::text = 'presentada' THEN 'ingresar' END,
      importe = CASE WHEN $2::text = 'presentada' THEN $4::numeric END WHERE id = $1`, [p.id, estado, dias(-entero(5, 10)), entero(100, 4000)]);
    await q(`UPDATE documentos_requeridos SET estado = 'recibido', fecha_recepcion = current_date - 5 WHERE expediente_id = $1`, [p.expediente_id]);
    await q(`UPDATE expedientes SET estado = $2::estado_expediente, fecha_finalizacion = CASE WHEN $2::text = 'finalizado' THEN current_date - 2 END WHERE id = $1`, [p.expediente_id, estado === 'presentada' ? 'finalizado' : 'en_preparacion']);
    if (estado === 'presentada') await q(`UPDATE vencimientos SET completado = true WHERE expediente_id = $1`, [p.expediente_id]);
  }

  // ---------- Tareas internas sin expediente ----------
  const internas = ['Actualizar tablas salariales de convenios', 'Revisar calendario laboral 2027', 'Preparar campaña de renta', 'Formación interna sobre VERI*FACTU', 'Revisar registro de actividades de tratamiento (art. 30 RGPD)', 'Archivar documentación en papel del trimestre'];
  for (const t of internas) {
    await q(`INSERT INTO tareas(titulo, responsable_id, creado_por, fecha_limite, prioridad, estado, origen) VALUES ($1,$2,$3,$4,$5,$6,'manual')`,
      [t, elegir(Object.values(U)), U['direccion'], dias(entero(-3, 40)), elegir(PRIOR), elegir(['pendiente', 'pendiente', 'en_curso', 'en_revision'])]);
  }
  await q(`INSERT INTO tarea_comentarios(tarea_id, usuario_id, texto) SELECT id, creado_por, 'Por favor, priorizad esta tarea esta semana.' FROM tareas WHERE origen = 'manual' LIMIT 3`);

  // ---------- Citas y vencimientos manuales ----------
  for (let i = 0; i < 10; i++) {
    const c = elegir(clientes.filter((x) => x.estado === 'activo'));
    const v = await q1<any>(`INSERT INTO vencimientos(titulo, tipo, fecha, hora, departamento_id, cliente_id, origen, created_by) VALUES ($1,'cita',$2,$3,$4,$5,'manual',$6) RETURNING id`,
      [`Reunión con ${c.nombre}`, dias(entero(-5, 25)), `${entero(9, 18)}:${elegir(['00', '30'])}`, dep[elegir(['LAB', 'FIS', 'ADM', 'TRA'])], c.id, U['direccion']]);
    await q(`INSERT INTO vencimiento_destinatarios VALUES ($1,$2)`, [v.id, elegir(Object.values(U))]);
  }

  // ---------- Comunicaciones ----------
  const asuntos: [string, string, string][] = [['llamada', 'entrante', 'Consulta sobre el estado del trámite'], ['email', 'saliente', 'Envío de borrador para revisión'], ['reunion', 'interna', 'Reunión de seguimiento'],
    ['mensaje', 'entrante', 'Envía fotografía del documento'], ['email', 'entrante', 'Remite documentación solicitada'], ['llamada', 'saliente', 'Aviso de vencimiento próximo']];
  for (const e of expedientes.slice(0, 70)) {
    for (let k = 0; k < entero(0, 3); k++) {
      const [tipo, dir, asunto] = elegir(asuntos);
      const f = sumarDias(e.fecha_apertura, entero(0, 20));
      if (f > hoy) continue;
      await q(`INSERT INTO comunicaciones(cliente_id, expediente_id, tipo, direccion, asunto, contenido, fecha, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [e.cliente_id, e.id, tipo, dir, asunto, 'Se informa al cliente y se deja constancia en el expediente.', `${f} ${entero(9, 18)}:15`, e.responsable_id]);
      await q(`INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,$3,'comunicacion',$4,$5)`,
        [e.id, e.cliente_id, e.responsable_id, `${tipo} (${dir}): ${asunto}`, `${f} ${entero(9, 18)}:15`]);
    }
  }

  // ---------- Documentos de ejemplo (archivos reales en el almacenamiento) ----------
  const PDFDocument = (await import('pdfkit')).default;
  const pdf = (titulo: string, texto: string) => new Promise<Buffer>((ok) => {
    const d = new PDFDocument({ size: 'A4', margin: 56 });
    const bufs: Buffer[] = [];
    d.on('data', (b) => bufs.push(b)); d.on('end', () => ok(Buffer.concat(bufs)));
    d.fontSize(16).text(titulo).moveDown().fontSize(10).text(texto).moveDown().fillColor('#b91c1c').text('DOCUMENTO FICTICIO DE DEMOSTRACIÓN');
    d.end();
  });
  const tiposDoc: [string, string][] = [['dni_nie', 'DNI del cliente'], ['contrato', 'Contrato firmado'], ['justificante_presentacion', 'Justificante de presentación'], ['notificacion', 'Notificación recibida'],
    ['permiso_circulacion', 'Permiso de circulación'], ['modelo_tributario', 'Modelo presentado'], ['escritura', 'Escritura de constitución'], ['resolucion', 'Resolución administrativa']];
  for (const e of expedientes.slice(0, 45)) {
    const n = entero(1, 3);
    const cli = clientes.find((c) => c.id === e.cliente_id);
    for (let k = 0; k < n; k++) {
      const [tipo, nombre] = elegir(tiposDoc);
      const buf = await pdf(`${nombre} · ${e.numero}`, `Cliente: ${cli.nombre}\nExpediente: ${e.numero} · ${e.asunto}`);
      const dir = path.join('clientes', cli.codigo, e.numero);
      fs.mkdirSync(path.join(config.storageDir, dir), { recursive: true });
      const archivo = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${nombre.replace(/\s+/g, '_')}.pdf`;
      fs.writeFileSync(path.join(config.storageDir, dir, archivo), buf);
      const caducidad = tipo === 'dni_nie' ? dias(entero(-20, 400)) : null;
      const d = await q1<any>(`INSERT INTO documentos(grupo_id, cliente_id, expediente_id, departamento_id, tipo_documento, nombre, nombre_archivo, ruta, mime, tamano, sha256, etiquetas, fecha_caducidad, subido_por, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'application/pdf',$9,$10,$11,$12,$13,$14) RETURNING id`,
        [crypto.randomUUID(), cli.id, e.id, e.departamento_id, tipo, nombre, `${nombre}.pdf`, path.join(dir, archivo), buf.length, sha256(buf),
          rnd() < 0.5 ? ['original'] : ['copia', 'digitalizado'], caducidad, e.responsable_id, `${sumarDias(e.fecha_apertura, k)} 10:00`]);
      await q(`INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,$3,'documento',$4,$5)`,
        [e.id, cli.id, e.responsable_id, `Documento incorporado: ${nombre}`, `${sumarDias(e.fecha_apertura, k)} 10:00`]);
      if (k === 0) await q(`UPDATE documentos_requeridos SET documento_id = $1 WHERE id = (SELECT min(id) FROM documentos_requeridos WHERE expediente_id = $2 AND estado = 'recibido')`, [d.id, e.id]);
    }
  }
  // Plantillas documentales
  for (const [nombre, texto] of [['Hoja de encargo profesional', 'Plantilla de hoja de encargo (arts. 1544 y ss. Código Civil).'], ['Solicitud de documentación al cliente', 'Plantilla de solicitud de documentación.'],
    ['Cláusula informativa RGPD', 'Información a interesados (arts. 13 y 14 RGPD; art. 11 LOPDGDD).']]) {
    const buf = await pdf(nombre, texto);
    fs.mkdirSync(path.join(config.storageDir, 'plantillas'), { recursive: true });
    const archivo = `${Date.now()}-${nombre.replace(/\s+/g, '_')}.pdf`;
    fs.writeFileSync(path.join(config.storageDir, 'plantillas', archivo), buf);
    await q(`INSERT INTO documentos(grupo_id, tipo_documento, nombre, nombre_archivo, ruta, mime, tamano, sha256, es_plantilla, subido_por) VALUES ($1,'plantilla',$2,$3,$4,'application/pdf',$5,$6,true,$7)`,
      [crypto.randomUUID(), nombre, `${nombre}.pdf`, path.join('plantillas', archivo), buf.length, sha256(buf), U['direccion']]);
  }

  // ---------- Facturación ----------
  const conc = await q<any>('SELECT * FROM conceptos_facturacion');
  let huellaAnterior: string | null = null;
  const facturables = expedientes.filter((e) => ['finalizado', 'resuelto'].includes(e.estado)).sort((a, b) => (a.fecha_finalizacion < b.fecha_finalizacion ? -1 : 1));
  const contador: Record<string, number> = {};
  for (const e of facturables) {
    if (!e.fecha_finalizacion || e.fecha_finalizacion > hoy) continue;
    const cli = clientes.find((c) => c.id === e.cliente_id);
    const fecha = sumarDias(e.fecha_finalizacion, 1) > hoy ? hoy : sumarDias(e.fecha_finalizacion, 1);
    const anio = fecha.slice(0, 4);
    contador[anio] = (contador[anio] ?? 0) + 1;
    const lineas = [{ descripcion: `Honorarios: ${e.asunto} (${e.numero})`, cantidad: 1, precio: Number(e.honorarios) || 60, iva: 21, sup: false }];
    if (e.departamento_id === dep.TRA) lineas.push({ descripcion: 'Tasa DGT (suplido)', cantidad: 1, precio: 55.7, iva: 0, sup: true });
    const base = lineas.filter((l) => !l.sup).reduce((s, l) => s + l.precio * l.cantidad, 0);
    const sup = lineas.filter((l) => l.sup).reduce((s, l) => s + l.precio, 0);
    const retPct = cli.tipo === 'particular' ? 0 : 15;
    const iva = Math.round(base * 21) / 100, ret = Math.round(base * retPct) / 100;
    const total = Math.round((base + iva - ret + sup) * 100) / 100;
    const num = `F${anio}-${String(contador[anio]).padStart(5, '0')}`;
    const huella: string = sha256(['B00000000', num, fecha, 'ordinaria', iva.toFixed(2), total.toFixed(2), huellaAnterior ?? ''].join('|'));
    const venc = sumarDias(fecha, 30);
    const r = rnd();
    const cobrado = r < 0.65 ? total : r < 0.75 ? Math.round(total / 2 * 100) / 100 : 0;
    const estado = cobrado >= total ? 'cobrada' : venc < hoy ? 'impagada' : cobrado > 0 ? 'cobro_parcial' : 'emitida';
    const f = await q1<any>(`INSERT INTO facturas(serie, numero, numero_completo, cliente_id, expediente_id, departamento_id, fecha_emision, fecha_operacion, fecha_vencimiento, estado, retencion_pct,
        base, cuota_iva, retencion, suplidos, total, cobrado, forma_pago, huella, huella_anterior, registro_generado_at, cliente_snapshot, created_by)
      VALUES ('F',$1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'Transferencia bancaria',$16,$17,$6::date + time '18:00',$18,$19) RETURNING id`,
      [contador[anio], num, cli.id, e.id, e.departamento_id, fecha, venc, estado, retPct, base, iva, ret, sup, total, cobrado, huella, huellaAnterior,
        JSON.stringify({ nombre: cli.nombre, nif: cli.nif, direccion: cli.direccion, codigo_postal: cli.codigo_postal, localidad: cli.localidad, provincia: cli.provincia }), U['direccion']]);
    huellaAnterior = huella;
    for (const [i, l] of lineas.entries()) {
      await q(`INSERT INTO lineas_documento(factura_id, descripcion, cantidad, precio, iva_pct, es_suplido, orden, concepto_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [f.id, l.descripcion, l.cantidad, l.precio, l.iva, l.sup, i, l.sup ? conc.find((c) => c.codigo === 'TASA-DGT')?.id : null]);
    }
    if (cobrado > 0) await q(`INSERT INTO cobros(factura_id, fecha, importe, medio, usuario_id) VALUES ($1,$2,$3,'transferencia',$4)`, [f.id, sumarDias(fecha, entero(0, 25)) > hoy ? hoy : sumarDias(fecha, entero(0, 25)), cobrado, U['direccion']]);
    await q(`INSERT INTO actuaciones(expediente_id, cliente_id, usuario_id, tipo, descripcion, fecha) VALUES ($1,$2,$3,'factura',$4,$5)`, [e.id, cli.id, U['direccion'], `Factura ${num} emitida (${total.toFixed(2)} €)`, `${fecha} 18:00`]);
  }
  for (const [anio, n] of Object.entries(contador)) await q(`INSERT INTO contadores VALUES ($1,$2)`, [`factura-F-${anio}`, n]);
  // Igualas mensuales en borrador para revisión
  for (const c of empresasCli.slice(0, 3)) {
    const l = conc.find((x) => x.codigo === 'IGUALA-FIS');
    const base = Number(l.precio);
    const f = await q1<any>(`INSERT INTO facturas(serie, cliente_id, departamento_id, estado, retencion_pct, base, cuota_iva, retencion, total, forma_pago, created_by)
      VALUES ('F',$1,$2,'borrador',15,$3,$4,$5,$6,'Domiciliación bancaria',$7) RETURNING id`, [c.id, dep.FIS, base, base * 0.21, base * 0.15, base * 1.06, U['direccion']]);
    await q(`INSERT INTO lineas_documento(factura_id, concepto_id, descripcion, cantidad, precio, iva_pct, orden) VALUES ($1,$2,$3,1,$4,21,0)`, [f.id, l.id, `${l.descripcion} · ${hoy.slice(5, 7)}/${hoy.slice(0, 4)}`, base]);
  }
  // Presupuesto de ejemplo
  {
    const c = clientes.find((x) => x.estado === 'potencial');
    const p = await q1<any>(`INSERT INTO presupuestos(numero, cliente_id, departamento_id, fecha, estado, retencion_pct, base, cuota_iva, retencion, total, observaciones, created_by)
      VALUES ($1,$2,$3,current_date - 3,'enviado',15,1680,352.8,252,1780.8,'Incluye contabilidad, impuestos trimestrales y anuales, y nóminas de hasta 3 trabajadores.',$4) RETURNING id`,
      [`P${hoy.slice(0, 4)}-00001`, c.id, dep.FIS, U['direccion']]);
    await q(`INSERT INTO lineas_documento(presupuesto_id, descripcion, cantidad, precio, iva_pct, orden) VALUES ($1,'Iguala mensual asesoría fiscal y contable',12,120,21,0),($1,'Iguala mensual asesoría laboral',12,20,21,1)`, [p.id]);
    await q(`INSERT INTO contadores VALUES ($1, 1)`, [`presupuesto-${hoy.slice(0, 4)}`]);
  }
  // Gastos
  const provs: [string, string, string, number][] = [['Suministros de Oficina Centro, S.L.', 'Material de oficina', 'Material', 21], ['Software de Gestión, S.A.', 'Licencias de software', 'Software', 21],
    ['Eléctrica del Sur, S.A.', 'Suministro eléctrico', 'Suministros', 21], ['Colegio Profesional', 'Cuota colegial', 'Cuotas', 0], ['Gestoría Externa Norte', 'Colaboración externa', 'Servicios profesionales', 21]];
  for (let i = 0; i < 30; i++) {
    const [prov, conc2, cat, ivaP] = elegir(provs);
    const base = entero(30, 600);
    await q(`INSERT INTO gastos(fecha, proveedor, concepto, categoria, departamento_id, base, iva_pct, cuota_iva, total, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [dias(-entero(0, 330)), prov, conc2, cat, rnd() < 0.5 ? dep[elegir(['LAB', 'FIS', 'ADM', 'TRA'])] : null, base, ivaP, base * ivaP / 100, base * (1 + ivaP / 100), U['direccion']]);
  }

  // ---------- Automatizaciones: vencimientos de contratos/ITV y avisos ----------
  await ejecutarTareasDiarias({ forzarInforme: true });

  const resumen = await q1(`SELECT (SELECT count(*) FROM clientes)::int AS clientes, (SELECT count(*) FROM expedientes)::int AS expedientes, (SELECT count(*) FROM tareas)::int AS tareas,
    (SELECT count(*) FROM documentos)::int AS documentos, (SELECT count(*) FROM facturas)::int AS facturas, (SELECT count(*) FROM vencimientos)::int AS vencimientos,
    (SELECT count(*) FROM trabajadores)::int AS trabajadores, (SELECT count(*) FROM vehiculos)::int AS vehiculos, (SELECT count(*) FROM notificaciones)::int AS notificaciones`);
  console.log('✔ Datos de demostración cargados', resumen);
  console.log('Usuarios de demostración (contraseña: Despacho2026!): admin@despacho.demo, direccion@despacho.demo, laboral@despacho.demo, fiscal@despacho.demo, trafico@despacho.demo, consulta@despacho.demo …');
}

main().then(() => pool.end()).catch((e) => { console.error(e); pool.end(); process.exit(1); });
