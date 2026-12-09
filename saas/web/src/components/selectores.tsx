import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useDepartamentos, useTiposTramite, useUsuariosBasico } from '../lib/datos';
import { Select, cx } from './ui';

/** Selector con búsqueda remota (clientes, expedientes, vehículos, trabajadores). */
function Buscador({ valor, onCambio, url, etiquetaDe, placeholder, extra, disabled }:
  { valor: number | null | undefined; onCambio: (id: number | null, fila?: any) => void; url: (q: string) => string; etiquetaDe: (f: any) => string;
    placeholder: string; extra?: string; disabled?: boolean }) {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [seleccion, setSeleccion] = useState<any>(null);
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ['buscador', url(texto), extra], queryFn: () => api.get<any>(url(texto)), enabled: abierto });
  const lista: any[] = Array.isArray(data) ? data : data?.datos ?? [];
  // Cargar etiqueta del valor inicial
  const { data: inicial } = useQuery({ queryKey: ['buscador-id', url(''), valor], queryFn: () => api.get<any>(`${url('').split('?')[0]}/${valor}`), enabled: !!valor && !seleccion });
  useEffect(() => { if (inicial && !seleccion) setSeleccion(inicial); }, [inicial, seleccion]);
  useEffect(() => { if (!valor) setSeleccion(null); }, [valor]);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  if (valor && seleccion) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span className="truncate">{etiquetaDe(seleccion)}</span>
        {!disabled && <button type="button" onClick={() => { onCambio(null); setSeleccion(null); }} className="text-slate-400 hover:text-slate-700" aria-label="Quitar"><X className="size-4" /></button>}
      </div>
    );
  }
  return (
    <div className="relative" ref={ref}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
        <input value={texto} disabled={disabled} onChange={(e) => { setTexto(e.target.value); setAbierto(true); }} onFocus={() => setAbierto(true)} placeholder={placeholder}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm shadow-sm focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-100" />
      </div>
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {lista.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">Sin resultados</div>}
          {lista.map((f) => (
            <button type="button" key={f.id} onClick={() => { setSeleccion(f); onCambio(f.id, f); setAbierto(false); setTexto(''); }}
              className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-marca-50">{etiquetaDe(f)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export const SelectorCliente = (p: { valor: number | null | undefined; onCambio: (id: number | null, f?: any) => void; disabled?: boolean; soloEmpresas?: boolean }) => (
  <Buscador {...p} placeholder="Buscar cliente por nombre, NIF o código…" url={(q) => `/clientes${qs({ q, por_pagina: 15 })}`}
    etiquetaDe={(c) => `${c.codigo} · ${c.nombre}${c.nif ? ` (${c.nif})` : ''}`} />
);
export const SelectorExpediente = (p: { valor: number | null | undefined; onCambio: (id: number | null, f?: any) => void; clienteId?: number | null; disabled?: boolean }) => (
  <Buscador {...p} extra={String(p.clienteId ?? '')} placeholder="Buscar expediente por número o asunto…"
    url={(q) => `/expedientes${qs({ q, cliente_id: p.clienteId, por_pagina: 15 })}`} etiquetaDe={(e) => `${e.numero} · ${e.asunto}`} />
);
export const SelectorVehiculo = (p: { valor: number | null | undefined; onCambio: (id: number | null, f?: any) => void; disabled?: boolean }) => (
  <Buscador {...p} placeholder="Buscar por matrícula, bastidor o marca…" url={(q) => `/vehiculos${qs({ q, por_pagina: 15 })}`}
    etiquetaDe={(v) => `${v.matricula} · ${v.marca ?? ''} ${v.modelo ?? ''}`} />
);
export const SelectorTrabajador = (p: { valor: number | null | undefined; onCambio: (id: number | null, f?: any) => void; empresaId?: number | null; disabled?: boolean }) => (
  <Buscador {...p} extra={String(p.empresaId ?? '')} placeholder="Buscar trabajador…" url={(q) => `/laboral/trabajadores${qs({ q, empresa_id: p.empresaId, por_pagina: 15 })}`}
    etiquetaDe={(t) => `${t.nombre}${t.nif ? ` (${t.nif})` : ''}${t.empresa ? ` · ${t.empresa}` : ''}`} />
);

export function SelectorUsuario({ valor, onCambio, vacio = 'Sin asignar', departamentoId, disabled }: { valor: any; onCambio: (v: number | null) => void; vacio?: string; departamentoId?: number | null; disabled?: boolean }) {
  const { data = [] } = useUsuariosBasico();
  const lista = data.filter((u) => u.rol !== 'consulta');
  const orden = departamentoId ? [...lista.filter((u) => u.departamento_id === departamentoId), ...lista.filter((u) => u.departamento_id !== departamentoId)] : lista;
  return <Select disabled={disabled} value={valor ?? ''} onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : null)} vacio={vacio}
    opciones={orden.map((u) => [u.id, `${u.nombre}${u.departamento_codigo ? ` (${u.departamento_codigo})` : ''}`])} />;
}

export function SelectorUsuarios({ valor = [], onCambio }: { valor: number[]; onCambio: (v: number[]) => void }) {
  const { data = [] } = useUsuariosBasico();
  return (
    <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-300 bg-white p-2">
      {data.filter((u) => u.rol !== 'consulta').map((u) => {
        const on = valor.includes(u.id);
        return (
          <button type="button" key={u.id} onClick={() => onCambio(on ? valor.filter((x) => x !== u.id) : [...valor, u.id])}
            className={cx('rounded-full border px-2.5 py-0.5 text-xs', on ? 'border-marca-700 bg-marca-700 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>{u.nombre}</button>
        );
      })}
    </div>
  );
}

export function SelectorDepartamento({ valor, onCambio, vacio = 'Todos los departamentos', disabled }: { valor: any; onCambio: (v: number | null) => void; vacio?: string; disabled?: boolean }) {
  const { data = [] } = useDepartamentos();
  return <Select disabled={disabled} value={valor ?? ''} onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : null)} vacio={vacio} opciones={data.map((d) => [d.id, d.nombre])} />;
}

export function SelectorTipoTramite({ valor, onCambio, departamentoId, disabled }: { valor: any; onCambio: (v: number | null, t?: any) => void; departamentoId?: number | null; disabled?: boolean }) {
  const { data = [] } = useTiposTramite();
  const lista = departamentoId ? data.filter((t) => t.departamento_id === departamentoId) : data;
  return (
    <select disabled={disabled} value={valor ?? ''} onChange={(e) => { const id = e.target.value ? Number(e.target.value) : null; onCambio(id, data.find((t) => t.id === id)); }}
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-100">
      <option value="">Sin tipo de trámite</option>
      {[...new Set(lista.map((t) => t.departamento))].map((d) => (
        <optgroup key={d} label={d}>{lista.filter((t) => t.departamento === d).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</optgroup>
      ))}
    </select>
  );
}
