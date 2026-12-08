import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q, q1 } from '../db.js';
import { ah, invalido, noEncontrado } from '../lib/errores.js';
import { requiere, validarPassword } from '../lib/auth.js';
import { auditar } from '../lib/auditoria.js';
import { actualizar, insertar } from '../lib/sql.js';
import { id, txt, txtReq, bool } from '../lib/validacion.js';

export const usuariosRouter = Router();

// Lista básica para selectores (responsables, colaboradores, destinatarios de avisos)
usuariosRouter.get('/basico', ah(async (_req, res) => {
  res.json(await q(`SELECT u.id, u.nombre, u.departamento_id, u.rol, u.cargo, d.codigo AS departamento_codigo
    FROM usuarios u LEFT JOIN departamentos d ON d.id = u.departamento_id WHERE u.activo ORDER BY u.nombre`));
}));

// Empleados con carga de trabajo (visible para todos los perfiles internos)
usuariosRouter.get('/', ah(async (_req, res) => {
  res.json(await q(`SELECT u.id, u.email, u.nombre, u.cargo, u.rol, u.activo, u.departamento_id, u.ultimo_acceso,
      u.bloqueado_hasta, d.nombre AS departamento, d.color AS departamento_color,
      (SELECT count(*)::int FROM expedientes e WHERE e.responsable_id = u.id AND e.estado NOT IN ('finalizado','archivado')) AS expedientes_abiertos,
      (SELECT count(*)::int FROM tareas t WHERE t.responsable_id = u.id AND t.estado <> 'completada') AS tareas_pendientes
    FROM usuarios u LEFT JOIN departamentos d ON d.id = u.departamento_id ORDER BY u.activo DESC, u.nombre`));
}));

const esquema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico no válido'),
  nombre: txtReq(150),
  departamento_id: id,
  cargo: txt(150),
  rol: z.enum(['admin', 'director', 'responsable', 'empleado', 'consulta']),
  activo: bool.optional(),
  password: z.string().optional(),
});

usuariosRouter.post('/', requiere('gestionar_usuarios'), ah(async (req, res) => {
  const d = esquema.parse(req.body);
  const err = validarPassword(d.password ?? '');
  if (err) throw invalido(err);
  const { password, ...resto } = d;
  const u = await insertar('usuarios', { ...resto, password_hash: await bcrypt.hash(password!, 12), debe_cambiar_password: true });
  await auditar(req, 'crear', 'usuario', u.id, { email: u.email, rol: u.rol });
  res.status(201).json({ id: u.id });
}));

usuariosRouter.put('/:id', requiere('gestionar_usuarios'), ah(async (req, res) => {
  const d = esquema.partial().parse(req.body);
  const { password, ...resto } = d;
  const datos: Record<string, unknown> = { ...resto };
  if (password) {
    const err = validarPassword(password);
    if (err) throw invalido(err);
    datos.password_hash = await bcrypt.hash(password, 12);
    datos.debe_cambiar_password = true;
  }
  if (Number(req.params.id) === req.user!.id && (d.rol && d.rol !== 'admin' || d.activo === false)) {
    throw invalido('No puede quitarse a sí mismo el perfil de administrador ni desactivarse');
  }
  const r = await actualizar('usuarios', Number(req.params.id), datos);
  if (!r) throw noEncontrado('Usuario');
  if (d.activo === false || password) await q('UPDATE sesiones SET revocada = true WHERE usuario_id = $1', [req.params.id]);
  await auditar(req, 'modificar', 'usuario', req.params.id, { ...resto, password_cambiada: !!password });
  res.json({ ok: true });
}));

usuariosRouter.post('/:id/desbloquear', requiere('gestionar_usuarios'), ah(async (req, res) => {
  await q('UPDATE usuarios SET bloqueado_hasta = NULL, intentos_fallidos = 0 WHERE id = $1', [req.params.id]);
  await auditar(req, 'desbloquear', 'usuario', req.params.id);
  res.json({ ok: true });
}));

usuariosRouter.get('/:id', ah(async (req, res) => {
  const u = await q1(`SELECT id, email, nombre, cargo, rol, activo, departamento_id, ultimo_acceso FROM usuarios WHERE id = $1`, [req.params.id]);
  if (!u) throw noEncontrado('Usuario');
  res.json(u);
}));
