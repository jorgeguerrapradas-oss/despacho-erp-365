import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public detalles?: unknown) { super(message); }
}
export const noEncontrado = (que = 'Registro') => new HttpError(404, `${que} no encontrado`);
export const prohibido = (msg = 'No tiene permisos para realizar esta acción') => new HttpError(403, msg);
export const invalido = (msg: string, detalles?: unknown) => new HttpError(400, msg, detalles);

/** Envuelve handlers async para que los errores lleguen al middleware de errores. */
export const ah = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res, next).catch(next); };

const MENSAJES_PG: Record<string, string> = {
  '23505': 'Ya existe un registro con esos datos (valor duplicado)',
  '23503': 'El registro está relacionado con otros datos y no puede eliminarse o la referencia no existe',
  '23514': 'Algún valor no es válido',
  '22P02': 'Formato de dato no válido',
};

export function manejadorErrores(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Datos no válidos',
      campos: err.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
    });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, detalles: err.detalles });
  if (err?.code && MENSAJES_PG[err.code]) {
    return res.status(err.code === '23503' ? 409 : 400).json({ error: MENSAJES_PG[err.code], detalle: err.detail });
  }
  if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'El archivo o la petición supera el tamaño máximo permitido' });
  }
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Error interno del servidor. Se ha registrado la incidencia.' });
}
