import { createContext, useContext, useEffect, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, X, ArrowUpDown } from 'lucide-react';
import { ApiError } from '../lib/api';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ------------------------------------------------------------------ Botones
type Variante = 'primario' | 'secundario' | 'peligro' | 'fantasma' | 'exito';
const VAR: Record<Variante, string> = {
  primario: 'bg-marca-700 text-white hover:bg-marca-800 shadow-sm',
  secundario: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-sm',
  peligro: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  exito: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
  fantasma: 'text-slate-600 hover:bg-slate-100',
};
export function Boton({ variante = 'primario', cargando, icono, children, className, tam = 'md', ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; cargando?: boolean; icono?: ReactNode; tam?: 'sm' | 'md' }) {
  return (
    <button {...p} disabled={p.disabled || cargando}
      className={cx('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        tam === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm', VAR[variante], className)}>
      {cargando ? <Loader2 className="size-4 animate-spin" /> : icono}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ Campos
const BASE_CAMPO = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-100 disabled:bg-slate-100';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(BASE_CAMPO, className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(BASE_CAMPO, className)} />;
export function Select({ className, opciones, vacio, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { opciones: [string | number, string][]; vacio?: string }) {
  return (
    <select {...p} className={cx(BASE_CAMPO, 'pr-8', className)}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}
export function Campo({ etiqueta, error, children, ayuda, className, requerido }: { etiqueta: string; error?: string; children: ReactNode; ayuda?: ReactNode; className?: string; requerido?: boolean }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{etiqueta}{requerido && <span className="text-red-500"> *</span>}</span>
      {children}
      {ayuda && !error && <span className="mt-1 block text-xs text-slate-500">{ayuda}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

// ------------------------------------------------------------------ Indicadores
export const Insignia = ({ children, className, color }: { children: ReactNode; className?: string; color?: string }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', className)}
    style={color ? { backgroundColor: color + '1a', color } : undefined}>{children}</span>
);
export const Mapa = ({ mapa, valor }: { mapa: Record<string, { t: string; c: string }>; valor?: string | null }) =>
  valor ? <Insignia className={mapa[valor]?.c ?? 'bg-slate-100 text-slate-700'}>{mapa[valor]?.t ?? valor}</Insignia> : null;
export const Dep = ({ codigo, color }: { codigo?: string | null; color?: string | null }) =>
  codigo ? <Insignia color={color ?? '#475569'} className="font-semibold">{codigo}</Insignia> : null;
export const Cargando = ({ texto = 'Cargando…' }: { texto?: string }) => (
  <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="size-5 animate-spin" />{texto}</div>
);
export const Vacio = ({ texto, accion }: { texto: string; accion?: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 p-10 text-center text-sm text-slate-500"><Info className="size-6 text-slate-400" />{texto}{accion}</div>
);
export function ErrorCaja({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{msg}</div>;
}
export const Tarjeta = ({ children, className, titulo, acciones }: { children: ReactNode; className?: string; titulo?: ReactNode; acciones?: ReactNode }) => (
  <section className={cx('rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
    {(titulo || acciones) && (
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-800">{titulo}</h3><div className="flex items-center gap-2">{acciones}</div>
      </header>
    )}
    {children}
  </section>
);
export function Cabecera({ titulo, subtitulo, acciones, color }: { titulo: ReactNode; subtitulo?: ReactNode; acciones?: ReactNode; color?: string }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-center gap-3">
        {color && <span className="h-9 w-1.5 rounded-full" style={{ backgroundColor: color }} />}
        <div><h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{titulo}</h1>{subtitulo && <p className="mt-0.5 text-sm text-slate-500">{subtitulo}</p>}</div>
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}
export function Kpi({ titulo, valor, icono, color = '#1e3a5f', onClick, detalle }: { titulo: string; valor: ReactNode; icono?: ReactNode; color?: string; onClick?: () => void; detalle?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition enabled:hover:border-marca-500 enabled:hover:shadow">
      {icono && <span className="flex size-10 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: color + '18', color }}>{icono}</span>}
      <span className="min-w-0"><span className="block truncate text-xs font-medium text-slate-500">{titulo}</span>
        <span className="block text-xl font-bold text-slate-900">{valor}</span>{detalle && <span className="block text-xs text-slate-500">{detalle}</span>}</span>
    </button>
  );
}

// ------------------------------------------------------------------ Pestañas
export function Pestanas({ pestanas, activa, onCambio }: { pestanas: { id: string; titulo: ReactNode; n?: number }[]; activa: string; onCambio: (id: string) => void }) {
  return (
    <div className="scroll-fino mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
      {pestanas.map((p) => (
        <button key={p.id} onClick={() => onCambio(p.id)}
          className={cx('-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', activa === p.id ? 'border-marca-700 text-marca-700' : 'border-transparent text-slate-500 hover:text-slate-800')}>
          {p.titulo}{p.n !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{p.n}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Modal
export function Modal({ abierto, onCerrar, titulo, children, pie, ancho = 'max-w-2xl' }: { abierto: boolean; onCerrar: () => void; titulo: ReactNode; children: ReactNode; pie?: ReactNode; ancho?: string }) {
  useEffect(() => {
    if (!abierto) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [abierto, onCerrar]);
  if (!abierto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-2 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className={cx('my-4 w-full rounded-xl bg-white shadow-2xl', ancho)} role="dialog" aria-modal="true">
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <button onClick={onCerrar} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cerrar"><X className="size-5" /></button>
        </header>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
        {pie && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{pie}</footer>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Confirmación
interface Confirmacion { titulo: string; mensaje: ReactNode; peligro?: boolean; boton?: string; resolver: (ok: boolean) => void }
const ConfirmCtx = createContext<(c: Omit<Confirmacion, 'resolver'>) => Promise<boolean>>(async () => false);
export const useConfirmar = () => useContext(ConfirmCtx);

// ------------------------------------------------------------------ Avisos (toasts)
interface Toast { id: number; tipo: 'ok' | 'error' | 'info'; texto: string }
const ToastCtx = createContext<{ ok: (t: string) => void; error: (e: unknown) => void; info: (t: string) => void }>(null as any);
export const useAviso = () => useContext(ToastCtx);

export function ProveedorUI({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [conf, setConf] = useState<Confirmacion | null>(null);
  const add = (tipo: Toast['tipo'], texto: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tipo, texto }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tipo === 'error' ? 7000 : 3500);
  };
  const ctx = {
    ok: (t: string) => add('ok', t),
    info: (t: string) => add('info', t),
    error: (e: unknown) => {
      if (e instanceof ApiError && e.campos?.length) add('error', `${e.message}: ${e.campos.map((c) => c.mensaje).join(' · ')}`);
      else add('error', e instanceof Error ? e.message : String(e));
    },
  };
  const confirmar = (c: Omit<Confirmacion, 'resolver'>) => new Promise<boolean>((resolver) => setConf({ ...c, resolver }));
  return (
    <ToastCtx.Provider value={ctx}>
      <ConfirmCtx.Provider value={confirmar}>
        {children}
        <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2">
          {toasts.map((t) => (
            <div key={t.id} className={cx('pointer-events-auto flex items-start gap-2 rounded-lg px-4 py-3 text-sm shadow-lg',
              t.tipo === 'ok' ? 'bg-emerald-700 text-white' : t.tipo === 'error' ? 'bg-red-700 text-white' : 'bg-slate-800 text-white')}>
              {t.tipo === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : t.tipo === 'error' ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
              <span>{t.texto}</span>
            </div>
          ))}
        </div>
        <Modal abierto={!!conf} onCerrar={() => { conf?.resolver(false); setConf(null); }} titulo={conf?.titulo ?? ''} ancho="max-w-md"
          pie={<>
            <Boton variante="secundario" onClick={() => { conf?.resolver(false); setConf(null); }}>Cancelar</Boton>
            <Boton variante={conf?.peligro ? 'peligro' : 'primario'} onClick={() => { conf?.resolver(true); setConf(null); }}>{conf?.boton ?? 'Confirmar'}</Boton>
          </>}>
          <div className="text-sm text-slate-700">{conf?.mensaje}</div>
        </Modal>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ Tabla
export interface Columna<T> { clave: string; titulo: string; render?: (f: T) => ReactNode; ordenable?: boolean; className?: string; oculta?: 'sm' | 'md' | 'lg' }
export function Tabla<T extends { id?: number | string }>({ columnas, filas, onFila, orden, onOrden, vacio = 'No hay registros', claveFila }:
  { columnas: Columna<T>[]; filas: T[]; onFila?: (f: T) => void; orden?: { campo: string; dir: 'asc' | 'desc' }; onOrden?: (campo: string) => void; vacio?: string; claveFila?: (f: T, i: number) => string | number }) {
  const ocultar = (o?: string) => (o === 'sm' ? 'hidden sm:table-cell' : o === 'md' ? 'hidden md:table-cell' : o === 'lg' ? 'hidden lg:table-cell' : '');
  if (!filas.length) return <Vacio texto={vacio} />;
  return (
    <div className="scroll-fino overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>{columnas.map((c) => (
            <th key={c.clave} className={cx('px-3 py-2.5', ocultar(c.oculta), c.className)}>
              {c.ordenable && onOrden ? (
                <button className="inline-flex items-center gap-1 uppercase hover:text-slate-800" onClick={() => onOrden(c.clave)}>
                  {c.titulo}<ArrowUpDown className={cx('size-3', orden?.campo === c.clave ? 'text-marca-700' : 'opacity-40')} />
                </button>
              ) : c.titulo}
            </th>
          ))}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filas.map((f, i) => (
            <tr key={claveFila ? claveFila(f, i) : (f.id ?? i)} onClick={onFila ? () => onFila(f) : undefined} className={cx(onFila && 'cursor-pointer hover:bg-marca-50/60')}>
              {columnas.map((c) => <td key={c.clave} className={cx('px-3 py-2.5 align-top', ocultar(c.oculta), c.className)}>{c.render ? c.render(f) : (f as any)[c.clave]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Paginador({ pagina, total, porPagina, onPagina }: { pagina: number; total: number; porPagina: number; onPagina: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
      <span>{total} registro{total === 1 ? '' : 's'}</span>
      <div className="flex items-center gap-2">
        <Boton tam="sm" variante="secundario" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)} icono={<ChevronLeft className="size-3.5" />}>Anterior</Boton>
        <span>Página {pagina} de {paginas}</span>
        <Boton tam="sm" variante="secundario" disabled={pagina >= paginas} onClick={() => onPagina(pagina + 1)}>Siguiente<ChevronRight className="size-3.5" /></Boton>
      </div>
    </div>
  );
}
