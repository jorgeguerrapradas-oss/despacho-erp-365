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
import { ajustarAHabil, hoyISO, sumarDias } from './lib/fechas.js';
import { cargarDatosMaestros } from './datosMaestros.js';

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

  const { dep, T, fest } = await cargarDatosMaestros({ ejercicios: [2025, 2026, 2027] });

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
