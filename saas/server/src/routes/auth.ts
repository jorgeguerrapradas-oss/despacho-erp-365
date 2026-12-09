import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { q, q1 } from '../db.js';
import { ah, HttpError, invalido } from '../lib/errores.js';
import { autenticar, COOKIE, crearSesion, permisosDe, validarPassword } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { sha256 } from '../lib/cifrado.js';
import { config } from '../config.js';

export const authRouter = Router();

const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;

const limitadorLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espere unos minutos.' } });

authRouter.post('/login', limitadorLogin, ah(async (req, res) => {
  const { email, password } = z.object({ email: z.string().trim().toLowerCase(), password: z.string() }).parse(req.body);
  const u = await q1<any>('SELECT * FROM usuarios WHERE email = $1', [email]);
  const generico = new HttpError(401, 'Usuario o contraseña incorrectos');
  if (!u || !u.activo) {
    await auditar(req, 'login_fallido', 'usuario', null, { email });
    throw generico;
  }
  if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) {
    await auditar(req, 'login_bloqueado', 'usuario', u.id, null, u.id);
    throw new HttpError(423, `Cuenta bloqueada temporalmente por intentos fallidos. Inténtelo después de ${BLOQUEO_MIN} minutos.`);
  }
  if (!(await bcrypt.compare(password, u.password_hash))) {
    const intentos = u.intentos_fallidos + 1;
    const bloquear = intentos >= MAX_INTENTOS;
    await q(`UPDATE usuarios SET intentos_fallidos = $2::int,
             bloqueado_hasta = CASE WHEN $3::boolean THEN now() + make_interval(mins => $4::int) ELSE NULL END WHERE id = $1`,
      [u.id, bloquear ? 0 : intentos, bloquear, BLOQUEO_MIN]);
    await auditar(req, 'login_fallido', 'usuario', u.id, { intentos }, u.id);
    throw generico;
  }
  await q('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = now() WHERE id = $1', [u.id]);
  await crearSesion(res, req, u.id);
  await auditar(req, 'login', 'usuario', u.id, null, u.id);
  res.json({ ok: true });
}));

authRouter.post('/logout', ah(async (req, res) => {
  const token = req.cookies?.[COOKIE];
  if (token) {
    const s = await q1<any>('UPDATE sesiones SET revocada = true WHERE token_hash = $1 RETURNING usuario_id', [sha256(token)]);
    if (s) await auditar(req, 'logout', 'usuario', s.usuario_id, null, s.usuario_id);
  }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}));

authRouter.get('/me', autenticar, ah(async (req, res) => {
  const u = req.user!;
  const dep = u.departamento_id ? await q1('SELECT id, codigo, nombre, color FROM departamentos WHERE id=$1', [u.departamento_id]) : null;
  res.json({ ...u, departamento: dep, permisos: permisosDe(u.rol), inactividad_minutos: config.sessionIdleMinutes });
}));

authRouter.post('/password', autenticar, ah(async (req, res) => {
  const { actual, nueva } = z.object({ actual: z.string(), nueva: z.string() }).parse(req.body);
  const u = await q1<any>('SELECT password_hash FROM usuarios WHERE id = $1', [req.user!.id]);
  if (!(await bcrypt.compare(actual, u.password_hash))) throw invalido('La contraseña actual no es correcta');
  const err = validarPassword(nueva);
  if (err) throw invalido(err);
  await q('UPDATE usuarios SET password_hash = $2, debe_cambiar_password = false, updated_at = now() WHERE id = $1',
    [req.user!.id, await bcrypt.hash(nueva, 12)]);
  // Cierra el resto de sesiones del usuario
  await q('UPDATE sesiones SET revocada = true WHERE usuario_id = $1 AND id <> $2', [req.user!.id, req.user!.sesion_id]);
  await auditar(req, 'cambio_password', 'usuario', req.user!.id);
  res.json({ ok: true });
}));

authRouter.get('/sesiones', autenticar, ah(async (req, res) => {
  res.json(await q(`SELECT id, created_at, ultima_actividad, ip, user_agent, id = $2 AS actual FROM sesiones
    WHERE usuario_id = $1 AND NOT revocada AND expira_at > now() ORDER BY ultima_actividad DESC`, [req.user!.id, req.user!.sesion_id]));
}));

authRouter.delete('/sesiones/:id', autenticar, ah(async (req, res) => {
  await q('UPDATE sesiones SET revocada = true WHERE id = $1 AND usuario_id = $2', [req.params.id, req.user!.id]);
  res.json({ ok: true });
}));
