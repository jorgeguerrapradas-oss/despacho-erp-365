import { Router } from 'express';
import { q, q1 } from '../db.js';
import { ah } from '../lib/errores.js';

export const notificacionesRouter = Router();

notificacionesRouter.get('/', ah(async (req, res) => {
  const soloNoLeidas = req.query.no_leidas === 'true';
  const [datos, cont] = await Promise.all([
    q(`SELECT * FROM notificaciones WHERE usuario_id = $1 ${soloNoLeidas ? 'AND NOT leida' : ''} ORDER BY created_at DESC LIMIT 100`, [req.user!.id]),
    q1<{ n: number }>(`SELECT count(*)::int AS n FROM notificaciones WHERE usuario_id = $1 AND NOT leida`, [req.user!.id]),
  ]);
  res.json({ datos, no_leidas: cont!.n });
}));

notificacionesRouter.post('/:id/leida', ah(async (req, res) => {
  await q('UPDATE notificaciones SET leida = true WHERE id = $1 AND usuario_id = $2', [req.params.id, req.user!.id]);
  res.json({ ok: true });
}));

notificacionesRouter.post('/leer-todas', ah(async (req, res) => {
  await q('UPDATE notificaciones SET leida = true WHERE usuario_id = $1 AND NOT leida', [req.user!.id]);
  res.json({ ok: true });
}));
