import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { antiCsrf, autenticar } from './lib/auth.js';
import { auditar } from './lib/auditoria.js';
import { manejadorErrores } from './lib/errores.js';
import { authRouter } from './routes/auth.js';
import { usuariosRouter } from './routes/usuarios.js';
import { maestrosRouter } from './routes/maestros.js';
import { clientesRouter } from './routes/clientes.js';
import { expedientesRouter } from './routes/expedientes.js';
import { documentosRouter } from './routes/documentos.js';
import { tareasRouter } from './routes/tareas.js';
import { calendarioRouter } from './routes/calendario.js';
import { notificacionesRouter } from './routes/notificaciones.js';
import { comunicacionesRouter } from './routes/comunicaciones.js';
import { laboralRouter } from './routes/laboral.js';
import { vehiculosRouter } from './routes/vehiculos.js';
import { fiscalRouter } from './routes/fiscal.js';
import { facturacionRouter } from './routes/facturacion.js';
import { dashboardRouter } from './routes/dashboard.js';
import { busquedaRouter } from './routes/busqueda.js';
import { informesRouter } from './routes/informes.js';
import { adminRouter } from './routes/admin.js';

export function crearApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], frameSrc: ["'self'", 'blob:'], objectSrc: ["'self'", 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"] } },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  app.use('/api', antiCsrf);
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  app.get('/api/salud', (_req, res) => { res.json({ ok: true }); });
  app.use('/api/auth', authRouter);

  // A partir de aquí, todas las rutas requieren sesión válida
  const api = express.Router();
  api.use(autenticar);
  // Registro automático de toda petición de modificación (complementa las entradas detalladas)
  api.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.on('finish', () => {
        if (res.statusCode >= 400) void auditar(req, 'peticion_denegada', req.baseUrl + req.path, null, { metodo: req.method, estado: res.statusCode });
      });
    }
    next();
  });
  api.use('/usuarios', usuariosRouter);
  api.use('/maestros', maestrosRouter);
  api.use('/clientes', clientesRouter);
  api.use('/expedientes', expedientesRouter);
  api.use('/documentos', documentosRouter);
  api.use('/tareas', tareasRouter);
  api.use('/calendario', calendarioRouter);
  api.use('/notificaciones', notificacionesRouter);
  api.use('/comunicaciones', comunicacionesRouter);
  api.use('/laboral', laboralRouter);
  api.use('/vehiculos', vehiculosRouter);
  api.use('/fiscal', fiscalRouter);
  api.use('/facturacion', facturacionRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/buscar', busquedaRouter);
  api.use('/informes', informesRouter);
  api.use('/admin', adminRouter);
  app.use('/api', api);
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Ruta no encontrada' }); });

  // Frontend compilado (producción)
  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web, {
      index: false,
      setHeaders(res, ruta) {
        const nombre = path.basename(ruta);
        if (ruta.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else if (nombre === 'sw.js' || nombre.endsWith('.html') || nombre.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
        else res.setHeader('Cache-Control', 'public, max-age=86400');
        if (nombre === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
      },
    }));
    app.get(/^(?!\/api).*/, (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(web, 'index.html')); });
  }
  app.use(manejadorErrores);
  return app;
}
export { config };
