/**
 * Puesta en marcha REAL (producción): crea las tablas, carga los datos maestros (sin datos personales)
 * y crea el primer usuario administrador. No borra nada: se niega a ejecutarse si ya hay usuarios.
 *
 * Variables de entorno:
 *   ADMIN_EMAIL, ADMIN_NOMBRE, ADMIN_PASSWORD   primer administrador (obligatorias)
 *   DESPACHO_NOMBRE, DESPACHO_NIF               datos del despacho (se completan después en Administración → Despacho)
 *
 * Uso:  npm run inicializar -w server   (o en Docker: docker compose run --rm app node server/dist/inicializar.js)
 */
import bcrypt from 'bcryptjs';
import { pool, q, q1 } from './db.js';
import { migrate } from './migrate.js';
import { cargarDatosMaestros } from './datosMaestros.js';
import { validarPassword } from './lib/auth.js';

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const nombre = process.env.ADMIN_NOMBRE?.trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !nombre) throw new Error('Indique ADMIN_EMAIL (correo válido) y ADMIN_NOMBRE');
  const err = validarPassword(password);
  if (err) throw new Error(`ADMIN_PASSWORD no válida: ${err}`);

  await migrate();
  const { n } = (await q1<{ n: number }>('SELECT count(*)::int AS n FROM usuarios'))!;
  if (n > 0) throw new Error('La base de datos ya tiene usuarios: la inicialización solo se hace una vez. Gestione los usuarios desde Administración.');

  const anio = new Date().getFullYear();
  await cargarDatosMaestros({
    ejercicios: [anio, anio + 1],
    despacho: {
      nombre: process.env.DESPACHO_NOMBRE ?? '', nif: process.env.DESPACHO_NIF ?? '', direccion: '', codigo_postal: '', localidad: '', provincia: '',
      telefono: '', email: '', iban: '', serie_facturas: 'F', dias_vencimiento_factura: 30, retencion_defecto: 15,
    },
  });
  await q(`INSERT INTO usuarios(email, password_hash, nombre, cargo, rol) VALUES ($1,$2,$3,'Administrador','admin')`, [email, await bcrypt.hash(password, 12), nombre]);
  console.log(`✔ Despacho inicializado. Entre con ${email} y complete los datos en Administración → Despacho.`);
  console.log('  Recuerde revisar los festivos autonómicos y locales en Administración → Avisos y festivos.');
}

main().then(() => pool.end()).catch((e) => { console.error('✘', e.message ?? e); void pool.end(); process.exit(1); });
