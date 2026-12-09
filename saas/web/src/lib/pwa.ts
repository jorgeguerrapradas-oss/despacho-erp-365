import { useEffect, useState } from 'react';

/** Evento no estándar de Chrome/Edge para ofrecer la instalación de la aplicación. */
interface EventoInstalacion extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let eventoInstalacion: EventoInstalacion | null = null;
let hayActualizacion = false;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export function registrarPwa() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); eventoInstalacion = e as EventoInstalacion; avisar(); });
  window.addEventListener('appinstalled', () => { eventoInstalacion = null; avisar(); });
  // Solo en producción: en desarrollo el service worker interferiría con la recarga en caliente de Vite.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nuevo = reg.installing;
        nuevo?.addEventListener('statechange', () => {
          if (nuevo.state === 'installed' && navigator.serviceWorker.controller) { hayActualizacion = true; avisar(); }
        });
      });
      // Comprobar versiones nuevas cada hora mientras la app está abierta
      setInterval(() => { void reg.update(); }, 60 * 60 * 1000);
    }).catch((e) => console.warn('No se pudo registrar el service worker', e));
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recargando) { recargando = true; location.reload(); } });
  });
}

export const esAppInstalada = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function usePwa() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); oyentes.add(f); return () => { oyentes.delete(f); }; }, []);
  return {
    puedeInstalar: !!eventoInstalacion && !esAppInstalada(),
    async instalar() {
      if (!eventoInstalacion) return;
      await eventoInstalacion.prompt();
      await eventoInstalacion.userChoice;
      eventoInstalacion = null; avisar();
    },
    hayActualizacion,
    async actualizar() {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.waiting?.postMessage('saltar-espera');
    },
  };
}

export function useEnLinea() {
  const [enLinea, setEnLinea] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setEnLinea(true); const off = () => setEnLinea(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return enLinea;
}
