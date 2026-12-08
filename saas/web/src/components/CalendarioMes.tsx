import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { TIPOS_VENCIMIENTO, hoyISO } from '../lib/formato';
import { Boton, cx } from './ui';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function CalendarioMes({ filtros = {}, compacto, onEvento, onDia }: { filtros?: Record<string, any>; compacto?: boolean; onEvento?: (e: any) => void; onDia?: (fecha: string) => void }) {
  const [mes, setMes] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const celdas = useMemo(() => {
    const inicio = new Date(mes); inicio.setDate(1 - ((mes.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(inicio); d.setDate(inicio.getDate() + i); return d; });
  }, [mes]);
  const desde = iso(celdas[0]), hasta = iso(celdas[41]);
  const { data = [] } = useQuery({ queryKey: ['calendario', desde, hasta, filtros], queryFn: () => api.get<any[]>(`/calendario${qs({ desde, hasta, ...filtros })}`) });
  const porDia = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const e of data) { const k = String(e.fecha).slice(0, 10); m.set(k, [...(m.get(k) ?? []), e]); }
    return m;
  }, [data]);
  const hoy = hoyISO();
  const max = compacto ? 2 : 4;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold capitalize text-slate-800">{MESES[mes.getMonth()]} {mes.getFullYear()}</h3>
        <div className="flex gap-1">
          <Boton tam="sm" variante="secundario" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} aria-label="Mes anterior"><ChevronLeft className="size-4" /></Boton>
          <Boton tam="sm" variante="secundario" onClick={() => { const d = new Date(); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoy</Boton>
          <Boton tam="sm" variante="secundario" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} aria-label="Mes siguiente"><ChevronRight className="size-4" /></Boton>
        </div>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-xs" style={{ gap: 1 }}>
        {DIAS.map((d) => <div key={d} className="bg-slate-50 px-1.5 py-1 text-center font-semibold text-slate-500">{d}</div>)}
        {celdas.map((d) => {
          const k = iso(d);
          const ev = porDia.get(k) ?? [];
          const fuera = d.getMonth() !== mes.getMonth();
          return (
            <div key={k} onClick={() => onDia?.(k)} className={cx('bg-white p-1', compacto ? 'min-h-16' : 'min-h-24 sm:min-h-28', fuera && 'bg-slate-50/80 text-slate-400', onDia && 'cursor-pointer hover:bg-marca-50/50')}>
              <div className={cx('mb-0.5 flex size-6 items-center justify-center rounded-full text-[11px] font-semibold', k === hoy && 'bg-marca-700 text-white')}>{d.getDate()}</div>
              <div className="space-y-0.5">
                {ev.slice(0, max).map((e) => {
                  const color = e.departamento_color ?? TIPOS_VENCIMIENTO[e.tipo]?.c ?? '#64748b';
                  return (
                    <button key={`${e.origen_evento}-${e.id}`} type="button" title={`${TIPOS_VENCIMIENTO[e.tipo]?.t ?? e.tipo}: ${e.titulo}`}
                      onClick={(x) => { x.stopPropagation(); onEvento?.(e); }}
                      className={cx('flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] leading-tight', e.completado && 'line-through opacity-50')}
                      style={{ backgroundColor: color + '1c', color }}>
                      {e.critico && !e.completado && <AlertTriangle className="size-3 shrink-0" />}
                      {e.hora && <span className="font-semibold">{String(e.hora).slice(0, 5)}</span>}<span className="truncate">{e.titulo}</span>
                    </button>
                  );
                })}
                {ev.length > max && <div className="px-1 text-[11px] text-slate-500">+{ev.length - max} más</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        {Object.entries(TIPOS_VENCIMIENTO).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ backgroundColor: v.c }} />{v.t}</span>)}
      </div>
    </div>
  );
}
