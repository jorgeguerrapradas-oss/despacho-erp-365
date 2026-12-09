/**
 * Datos maestros (catálogos sin datos personales): departamentos, configuración, tipos de trámite con su
 * base legal, conceptos de facturación, obligaciones fiscales y calendario fiscal.
 * Los usan tanto la carga de demostración (seed.ts) como la puesta en marcha real (inicializar.ts).
 */
import { q } from './db.js';
import { ajustarAHabil } from './lib/fechas.js';
import { plazosPorDefecto, fechaBase } from './lib/plazosFiscales.js';

export async function cargarDatosMaestros(opciones: { despacho?: Record<string, unknown>; ejercicios: number[] }) {
  const { despacho, ejercicios } = opciones;
  // ---------- Departamentos ----------
  await q(`INSERT INTO departamentos(codigo, nombre, color, icono) VALUES
    ('LAB','Laboral','#2563eb','briefcase'), ('FIS','Fiscal y contable','#059669','calculator'),
    ('ADM','Gestión administrativa','#d97706','landmark'), ('TRA','Tráfico y vehículos','#dc2626','car')`);
  const dep = Object.fromEntries((await q<any>('SELECT id, codigo FROM departamentos')).map((d) => [d.codigo, d.id])) as Record<string, number>;

  // ---------- Configuración ----------
  const cfg: Record<string, unknown> = {
    despacho: despacho ?? { nombre: 'Asesoría Demo, S.L.', nif: 'B00000000', direccion: 'Calle Mayor, 1, 2.º', codigo_postal: '28013', localidad: 'Madrid', provincia: 'Madrid',
      telefono: '910 000 000', email: 'info@asesoria-demo.es', iban: 'ES00 0000 0000 0000 0000 0000', serie_facturas: 'F', dias_vencimiento_factura: 30, retencion_defecto: 15 },
    avisos: { dias: [30, 15, 7, 3, 1], critico_dias: 3 },
    conservacion: { anios_clientes_inactivos: 6, anios_facturas: 6, anios_blanqueo: 10, anios_auditoria: 2 },
    // Fiestas nacionales 2026-2027 (Resoluciones de la Dirección General de Trabajo). Añada autonómicas y locales.
    festivos: ['2026-01-01', '2026-01-06', '2026-04-03', '2026-05-01', '2026-08-15', '2026-10-12', '2026-11-01', '2026-12-08', '2026-12-25',
      '2027-01-01', '2027-01-06', '2027-03-26', '2027-05-01', '2027-08-15', '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25'],
  };
  for (const [k, v] of Object.entries(cfg)) await q('INSERT INTO configuracion VALUES ($1,$2)', [k, JSON.stringify(v)]);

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
    ['130', 'Pago fraccionado IRPF (estimación directa)', 'trimestral', 'Art. 99 Ley 35/2006; arts. 109 a 111 RD 439/2007'],
    ['202', 'Pago fraccionado Impuesto sobre Sociedades', 'anual', 'Art. 40 Ley 27/2014'],
    ['390', 'IVA. Declaración resumen anual', 'anual', 'Art. 71.7 RD 1624/1992'],
    ['190', 'Resumen anual de retenciones', 'anual', 'Art. 108.3 RD 439/2007'],
    ['347', 'Declaración anual de operaciones con terceros', 'anual', 'Arts. 31 a 35 RD 1065/2007'],
    ['100', 'IRPF. Declaración anual', 'anual', 'Art. 97 Ley 35/2006'],
    ['200', 'Impuesto sobre Sociedades', 'anual', 'Art. 124 Ley 27/2014'],
  ];
  for (const [m, n, p, b] of obls) await q(`INSERT INTO obligaciones_fiscales(modelo, nombre, periodicidad, base_legal) VALUES ($1,$2,$3,$4)`, [m, n, p, b]);

  // ---------- Calendario fiscal de los ejercicios indicados ----------
  // (misma lógica que POST /fiscal/calendario/generar)
  const fest = new Set(cfg.festivos as string[]);
  for (const ej of ejercicios) {
    for (const o of await q<any>('SELECT * FROM obligaciones_fiscales')) {
      for (const p of plazosPorDefecto(o.modelo, o.periodicidad)) {
        const base = fechaBase(p, ej);
        await q(`INSERT INTO calendario_fiscal(obligacion_id, ejercicio, periodo, fecha_inicio, fecha_limite) VALUES ($1,$2,$3,$4,$5)`, [o.id, ej, p.periodo, `${base.slice(0, 8)}01`, ajustarAHabil(base, fest)]);
      }
    }
  }
  return { dep, T, cfg, fest };
}
