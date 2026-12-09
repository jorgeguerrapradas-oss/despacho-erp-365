import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BarChart3, Briefcase, Calculator, CalendarDays, Car, CheckSquare, ChevronDown, FileText, FolderOpen, Landmark, LayoutDashboard, LogOut, Menu,
  MessageSquare, Receipt, Search, Settings, ShieldCheck, User, Users, UsersRound, X, AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDepartamentos } from '../lib/datos';
import { fFechaHora } from '../lib/formato';
import { usePwa } from '../lib/pwa';
import { Boton, Cargando, Dep, Modal, cx } from './ui';

const ICONOS: Record<string, any> = { LAB: Briefcase, FIS: Calculator, ADM: Landmark, TRA: Car };
const RUTA_DEP: Record<string, string> = { LAB: '/laboral', FIS: '/fiscal', ADM: '/administrativo', TRA: '/trafico' };

function BotonInstalar() {
  const { puedeInstalar, instalar } = usePwa();
  if (!puedeInstalar) return null;
  return (
    <button onClick={() => void instalar()} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-marca-700 hover:bg-marca-50" title="Instalar como aplicación en este equipo">
      <Download className="size-4" /><span className="hidden sm:inline">Instalar app</span>
    </button>
  );
}

function AvisoActualizacion() {
  const { hayActualizacion, actualizar } = usePwa();
  if (!hayActualizacion) return null;
  return (
    <div className="flex items-center gap-2 bg-marca-50 px-5 py-2 text-sm text-marca-900">
      <RefreshCw className="size-4" />Hay una versión nueva de la aplicación.
      <button onClick={() => void actualizar()} className="font-semibold underline">Actualizar ahora</button>
    </div>
  );
}

function Enlace({ to, icono: I, children, color, onClick }: { to: string; icono: any; children: React.ReactNode; color?: string; onClick?: () => void }) {
  return (
    <NavLink to={to} onClick={onClick} end={to === '/'}
      className={({ isActive }) => cx('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white')}>
      <I className="size-4 shrink-0" style={color ? { color } : undefined} />{children}
    </NavLink>
  );
}

function Lateral({ onNavegar }: { onNavegar?: () => void }) {
  const { puede } = useAuth();
  const { data: deps = [] } = useDepartamentos();
  return (
    <nav className="scroll-fino flex h-full flex-col gap-5 overflow-y-auto px-3 py-4">
      <Link to="/" onClick={onNavegar} className="flex items-center gap-2 px-2 text-white">
        <span className="flex size-8 items-center justify-center rounded-lg bg-white/15 font-bold">D</span>
        <span className="leading-tight"><span className="block text-sm font-bold">Despacho</span><span className="block text-[11px] text-slate-300">Asesoría y gestoría</span></span>
      </Link>
      <div className="space-y-0.5">
        <Enlace to="/" icono={LayoutDashboard} onClick={onNavegar}>Panel de control</Enlace>
        <Enlace to="/clientes" icono={Users} onClick={onNavegar}>Clientes</Enlace>
        <Enlace to="/expedientes" icono={FolderOpen} onClick={onNavegar}>Expedientes</Enlace>
      </div>
      <div>
        <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Departamentos</p>
        <div className="space-y-0.5">
          {deps.map((d) => <Enlace key={d.id} to={RUTA_DEP[d.codigo] ?? '/expedientes'} icono={ICONOS[d.codigo] ?? FolderOpen} color={d.color} onClick={onNavegar}>{d.nombre}</Enlace>)}
        </div>
      </div>
      <div>
        <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Trabajo diario</p>
        <div className="space-y-0.5">
          <Enlace to="/calendario" icono={CalendarDays} onClick={onNavegar}>Calendario</Enlace>
          <Enlace to="/tareas" icono={CheckSquare} onClick={onNavegar}>Tareas</Enlace>
          <Enlace to="/documentos" icono={FileText} onClick={onNavegar}>Documentos</Enlace>
          <Enlace to="/comunicaciones" icono={MessageSquare} onClick={onNavegar}>Comunicaciones</Enlace>
        </div>
      </div>
      <div>
        <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Gestión</p>
        <div className="space-y-0.5">
          {puede('ver_facturacion') && <Enlace to="/facturacion" icono={Receipt} onClick={onNavegar}>Facturación</Enlace>}
          {puede('informes') && <Enlace to="/informes" icono={BarChart3} onClick={onNavegar}>Informes</Enlace>}
          <Enlace to="/empleados" icono={UsersRound} onClick={onNavegar}>Empleados</Enlace>
          {(puede('configurar') || puede('ver_auditoria')) && <Enlace to="/administracion" icono={Settings} onClick={onNavegar}>Administración</Enlace>}
        </div>
      </div>
      <p className="mt-auto px-3 text-[11px] leading-snug text-slate-400"><ShieldCheck className="mr-1 inline size-3" />Datos tratados conforme al RGPD y la LO 3/2018 (LOPDGDD).</p>
    </nav>
  );
}

function BuscadorGlobal() {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ['buscar', texto], queryFn: () => api.get<any>(`/buscar${qs({ q: texto })}`), enabled: texto.trim().length >= 2 });
  useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); ref.current?.querySelector('input')?.focus(); } };
    document.addEventListener('mousedown', f); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', k); };
  }, []);
  const ir = (url: string) => { nav(url); setAbierto(false); setTexto(''); };
  const grupos: [string, any[], (x: any) => React.ReactNode, (x: any) => string][] = data ? [
    ['Clientes', data.clientes, (c) => <><b>{c.nombre}</b> <span className="text-slate-500">{c.codigo} · {c.nif}</span></>, (c) => `/clientes/${c.id}`],
    ['Expedientes', data.expedientes, (e) => <><Dep codigo={e.departamento_codigo} color={e.departamento_color} /> <b>{e.numero}</b> {e.asunto} <span className="text-slate-500">· {e.cliente}</span></>, (e) => `/expedientes/${e.id}`],
    ['Documentos', data.documentos, (d) => <><b>{d.nombre}</b> <span className="text-slate-500">{d.cliente ?? ''} {d.expediente_numero ?? ''}</span></>, (d) => `/documentos${qs({ q: d.nombre })}`],
    ['Vehículos', data.vehiculos, (v) => <><b>{v.matricula}</b> {v.marca} {v.modelo} <span className="text-slate-500">{v.cliente ?? ''}</span></>, (v) => `/trafico/vehiculos/${v.id}`],
    ['Trabajadores', data.trabajadores, (t) => <><b>{t.nombre}</b> <span className="text-slate-500">{t.empresa}</span></>, (t) => `/laboral?trabajador=${t.id}`],
  ] : [];
  const total = grupos.reduce((s, g) => s + g[1].length, 0);
  return (
    <div className="relative w-full max-w-xl" ref={ref}>
      <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" />
      <input value={texto} onChange={(e) => { setTexto(e.target.value); setAbierto(true); }} onFocus={() => setAbierto(true)}
        placeholder="Buscar clientes, expedientes, documentos, matrículas… (Ctrl+K)"
        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-marca-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-marca-100" />
      {abierto && texto.trim().length >= 2 && (
        <div className="absolute z-40 mt-1 max-h-[70vh] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          {!data && <p className="p-3 text-sm text-slate-500">Buscando…</p>}
          {data && total === 0 && <p className="p-3 text-sm text-slate-500">Sin resultados para «{texto}»</p>}
          {grupos.filter((g) => g[1].length).map(([titulo, filas, render, url]) => (
            <div key={titulo} className="mb-1">
              <p className="px-2 pt-1 text-[11px] font-semibold uppercase text-slate-400">{titulo}</p>
              {filas.map((f: any) => <button key={f.id} onClick={() => ir(url(f))} className="block w-full truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-marca-50">{render(f)}</button>)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Notificaciones() {
  const [abierto, setAbierto] = useState(false);
  const qc = useQueryClient();
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ['notificaciones'], queryFn: () => api.get<any>('/notificaciones'), refetchInterval: 60_000 });
  useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  const abrir = async (n: any) => {
    if (!n.leida) await api.post(`/notificaciones/${n.id}/leida`);
    void qc.invalidateQueries({ queryKey: ['notificaciones'] });
    setAbierto(false);
    if (n.enlace) nav(n.enlace);
  };
  const leerTodas = async () => { await api.post('/notificaciones/leer-todas'); void qc.invalidateQueries({ queryKey: ['notificaciones'] }); };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setAbierto(!abierto)} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Notificaciones">
        <Bell className="size-5" />
        {data?.no_leidas > 0 && <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{data.no_leidas > 99 ? '99+' : data.no_leidas}</span>}
      </button>
      {abierto && (
        <div className="absolute right-0 z-40 mt-2 w-[min(92vw,400px)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-sm font-semibold">Notificaciones y avisos</span>
            {data?.no_leidas > 0 && <button onClick={leerTodas} className="text-xs text-marca-600 hover:underline">Marcar todas como leídas</button>}
          </div>
          <div className="scroll-fino max-h-[60vh] overflow-y-auto">
            {!data?.datos?.length && <p className="p-4 text-sm text-slate-500">No hay notificaciones.</p>}
            {data?.datos?.map((n: any) => (
              <button key={n.id} onClick={() => abrir(n)} className={cx('flex w-full gap-2 border-b border-slate-50 px-4 py-2.5 text-left hover:bg-slate-50', !n.leida && 'bg-marca-50/60')}>
                <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.tipo === 'critico' ? 'bg-red-600' : n.tipo === 'aviso' ? 'bg-amber-500' : 'bg-sky-500', n.leida && 'opacity-30')} />
                <span className="min-w-0"><span className={cx('block text-sm', !n.leida && 'font-semibold')}>{n.titulo}</span>
                  {n.mensaje && <span className="block truncate text-xs text-slate-500">{n.mensaje}</span>}
                  <span className="block text-[11px] text-slate-400">{fFechaHora(n.created_at)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuUsuario() {
  const { usuario, logout } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  if (!usuario) return null;
  const iniciales = usuario.nombre.split(' ').slice(0, 2).map((p) => p[0]).join('');
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setAbierto(!abierto)} className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-slate-100">
        <span className="flex size-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: usuario.departamento?.color ?? '#1e3a5f' }}>{iniciales}</span>
        <span className="hidden text-left leading-tight md:block"><span className="block text-sm font-medium">{usuario.nombre}</span><span className="block text-[11px] text-slate-500">{usuario.cargo ?? usuario.rol}</span></span>
        <ChevronDown className="size-4 text-slate-400" />
      </button>
      {abierto && (
        <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <Link to="/perfil" onClick={() => setAbierto(false)} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50"><User className="size-4" />Mi perfil y seguridad</Link>
          <button onClick={() => logout()} className="flex w-full items-center gap-2 px-4 py-2 text-sm text-red-700 hover:bg-red-50"><LogOut className="size-4" />Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const [menuMovil, setMenuMovil] = useState(false);
  const { aviso, seguir, logout, usuario } = useAuth();
  const loc = useLocation();
  useEffect(() => { setMenuMovil(false); }, [loc.pathname]);
  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 bg-marca-800 lg:block"><Lateral /></aside>
      {menuMovil && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMenuMovil(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-marca-800">
            <button className="absolute right-3 top-3 text-white" onClick={() => setMenuMovil(false)} aria-label="Cerrar menú"><X className="size-5" /></button>
            <Lateral onNavegar={() => setMenuMovil(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur sm:px-5">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMenuMovil(true)} aria-label="Abrir menú"><Menu className="size-5" /></button>
          <BuscadorGlobal />
          <div className="ml-auto flex items-center gap-1"><BotonInstalar /><Notificaciones /><MenuUsuario /></div>
        </header>
        <AvisoActualizacion />
        {usuario?.debe_cambiar_password && (
          <div className="flex items-center gap-2 bg-amber-50 px-5 py-2 text-sm text-amber-900"><AlertTriangle className="size-4" />Debe cambiar la contraseña asignada. <Link to="/perfil" className="font-semibold underline">Cambiar ahora</Link></div>
        )}
        <main className="scroll-fino flex-1 overflow-y-auto px-3 py-5 sm:px-6"><Suspense fallback={<Cargando />}><Outlet /></Suspense></main>
      </div>
      <Modal abierto={aviso} onCerrar={seguir} titulo="¿Sigue ahí?" ancho="max-w-md"
        pie={<><Boton variante="secundario" onClick={() => logout()}>Cerrar sesión</Boton><Boton onClick={seguir}>Continuar trabajando</Boton></>}>
        <p className="text-sm text-slate-700">Por seguridad, la sesión se cerrará automáticamente en menos de un minuto por inactividad.</p>
      </Modal>
    </div>
  );
}
