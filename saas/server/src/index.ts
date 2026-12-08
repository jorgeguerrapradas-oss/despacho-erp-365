import cron from 'node-cron';
import fs from 'node:fs';
import { crearApp } from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { ejecutarTareasDiarias } from './lib/automatizaciones.js';

await migrate();
fs.mkdirSync(config.storageDir, { recursive: true, mode: 0o700 });

const app = crearApp();
app.listen(config.port, () => console.log(`API del despacho escuchando en http://localhost:${config.port}`));

if (config.automationsCron) {
  // Automatizaciones diarias a las 07:00 (hora de Madrid)
  cron.schedule('0 7 * * *', () => {
    ejecutarTareasDiarias().then((r) => console.log('Automatizaciones diarias', r)).catch((e) => console.error('Error en automatizaciones', e));
  }, { timezone: 'Europe/Madrid' });
}
