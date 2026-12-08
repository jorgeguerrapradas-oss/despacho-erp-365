import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, registrarNoAutenticado } from './api';

export interface Usuario {
  id: number; nombre: string; email: string; rol: 'admin' | 'director' | 'responsable' | 'empleado' | 'consulta';
  departamento_id: number | null; departamento: { id: number; codigo: string; nombre: string; color: string } | null; cargo: string | null;
  permisos: string[]; inactividad_minutos: number; debe_cambiar_password: boolean;
}
interface Ctx {
  usuario: Usuario | null; cargando: boolean; aviso: boolean;
  login: (email: string, password: string) => Promise<void>; logout: (motivo?: string) => Promise<void>;
  puede: (p: string) => boolean; seguir: () => void; motivoSalida: string | null; recargar: () => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);
  const [aviso, setAviso] = useState(false);
  const [motivoSalida, setMotivo] = useState<string | null>(null);
  const ultimaActividad = useRef(Date.now());
  const qc = useQueryClient();

  const recargar = useCallback(async () => {
    try { setUsuario(await api.get<Usuario>('/auth/me')); } catch { setUsuario(null); } finally { setCargando(false); }
  }, []);
  useEffect(() => { void recargar(); }, [recargar]);

  const logout = useCallback(async (motivo?: string) => {
    try { await api.post('/auth/logout'); } catch { /* sesión ya cerrada */ }
    setUsuario(null); setAviso(false); setMotivo(motivo ?? null); qc.clear();
  }, [qc]);

  useEffect(() => { registrarNoAutenticado(() => { setUsuario((u) => { if (u) setMotivo('Su sesión ha caducado. Vuelva a iniciar sesión.'); return null; }); qc.clear(); }); }, [qc]);

  // Cierre automático de sesión por inactividad (aviso 1 minuto antes)
  useEffect(() => {
    if (!usuario) return;
    const marcar = () => { ultimaActividad.current = Date.now(); };
    const eventos = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true }));
    const limite = usuario.inactividad_minutos * 60_000;
    const t = setInterval(() => {
      const inactivo = Date.now() - ultimaActividad.current;
      if (inactivo >= limite) void logout('Sesión cerrada automáticamente por inactividad.');
      else setAviso(inactivo >= limite - 60_000);
    }, 5_000);
    return () => { eventos.forEach((e) => window.removeEventListener(e, marcar)); clearInterval(t); };
  }, [usuario, logout]);

  const login = async (email: string, password: string) => {
    await api.post('/auth/login', { email, password });
    setMotivo(null);
    ultimaActividad.current = Date.now();
    await recargar();
  };
  const seguir = () => { ultimaActividad.current = Date.now(); setAviso(false); void api.get('/auth/me'); };
  const puede = (p: string) => !!usuario?.permisos.includes(p);

  return <AuthCtx.Provider value={{ usuario, cargando, aviso, login, logout, puede, seguir, motivoSalida, recargar }}>{children}</AuthCtx.Provider>;
}
