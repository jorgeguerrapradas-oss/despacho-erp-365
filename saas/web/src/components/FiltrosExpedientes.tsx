import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, Search, X } from 'lucide-react';
import { ESTADOS_EXPEDIENTE, PRIORIDADES } from '../lib/formato';
import { useDepartamentos, useUsuariosBasico } from '../lib/datos';
import { Boton, Campo, Input, Select } from './ui';
import { SelectorTipoTramite } from './selectores';

const CLAVES = ['q', 'estado', 'situacion', 'departamento_id', 'responsable_id', 'prioridad', 'tipo_tramite_id', 'desde', 'hasta', 'mios', 'incluir_archivados', 'modelo_tributario', 'ejercicio', 'administracion'];
export const SITUACIONES: [string, string][] = [['abiertos', 'Abiertos'], ['proximos', 'Vencen en 15 días'], ['fuera_plazo', 'Fuera de plazo'], ['docs_pendientes', 'Con documentación pendiente']];

/** Lee los filtros de la URL (permite enlazar desde el panel de control). */
export function useFiltrosUrl(fijos: Record<string, any> = {}) {
  const [sp, setSp] = useSearchParams();
  const filtros: Record<string, string> = {};
  for (const k of CLAVES) { const v = sp.get(k); if (v) filtros[k] = v; }
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const limpiar = () => { const n = new URLSearchParams(); if (sp.get('pestana')) n.set('pestana', sp.get('pestana')!); setSp(n, { replace: true }); };
  return { filtros: { ...filtros, ...fijos }, set, limpiar, activos: Object.keys(filtros).length };
}

export function FiltrosExpedientes({ f, set, limpiar, activos, sinDepartamento, extra }: { f: Record<string, string>; set: (k: string, v: string) => void; limpiar: () => void; activos: number; sinDepartamento?: number; extra?: React.ReactNode }) {
  const [abiertos, setAbiertos] = useState(activos > 1);
  const { data: deps = [] } = useDepartamentos();
  const { data: usuarios = [] } = useUsuariosBasico();
  return (
    <div className="border-b border-slate-100 p-3">
      <div className="flex flex-col gap-2 md:flex-row">
        <div className="relative flex-1"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" />
          <Input className="pl-8" placeholder="Nº de expediente, asunto, cliente, NIF o nº de registro…" value={f.q ?? ''} onChange={(e) => set('q', e.target.value)} /></div>
        <Select className="md:w-56" value={f.situacion ?? ''} onChange={(e) => set('situacion', e.target.value)} vacio="Todas las situaciones" opciones={SITUACIONES} />
        <Select className="md:w-52" value={f.estado ?? ''} onChange={(e) => set('estado', e.target.value)} vacio="Todos los estados" opciones={Object.entries(ESTADOS_EXPEDIENTE).map(([k, v]) => [k, v.t])} />
        <div className="flex gap-2">
          <Boton variante={abiertos ? 'primario' : 'secundario'} icono={<Filter className="size-4" />} onClick={() => setAbiertos(!abiertos)}>Filtros{activos > 0 && ` (${activos})`}</Boton>
          {activos > 0 && <Boton variante="fantasma" icono={<X className="size-4" />} onClick={limpiar}>Limpiar</Boton>}
        </div>
      </div>
      {abiertos && (
        <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
          {!sinDepartamento && <Campo etiqueta="Departamento"><Select value={f.departamento_id ?? ''} onChange={(e) => set('departamento_id', e.target.value)} vacio="Todos" opciones={deps.map((d) => [d.id, d.nombre])} /></Campo>}
          <Campo etiqueta="Responsable"><Select value={f.responsable_id ?? ''} onChange={(e) => set('responsable_id', e.target.value)} vacio="Todos" opciones={usuarios.map((u: any) => [u.id, u.nombre])} /></Campo>
          <Campo etiqueta="Prioridad"><Select value={f.prioridad ?? ''} onChange={(e) => set('prioridad', e.target.value)} vacio="Todas" opciones={Object.entries(PRIORIDADES).map(([k, v]) => [k, v.t])} /></Campo>
          <Campo etiqueta="Tipo de trámite"><SelectorTipoTramite valor={f.tipo_tramite_id ? Number(f.tipo_tramite_id) : null} departamentoId={sinDepartamento ?? (f.departamento_id ? Number(f.departamento_id) : undefined)} onCambio={(v) => set('tipo_tramite_id', v ? String(v) : '')} /></Campo>
          <Campo etiqueta="Apertura desde"><Input type="date" value={f.desde ?? ''} onChange={(e) => set('desde', e.target.value)} /></Campo>
          <Campo etiqueta="Apertura hasta"><Input type="date" value={f.hasta ?? ''} onChange={(e) => set('hasta', e.target.value)} /></Campo>
          {extra}
          <div className="flex flex-col justify-end gap-1.5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-marca-700" checked={f.mios === 'true'} onChange={(e) => set('mios', e.target.checked ? 'true' : '')} />Solo mis expedientes</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-marca-700" checked={f.incluir_archivados === 'true'} onChange={(e) => set('incluir_archivados', e.target.checked ? 'true' : '')} />Incluir archivados</label>
          </div>
        </div>
      )}
    </div>
  );
}
