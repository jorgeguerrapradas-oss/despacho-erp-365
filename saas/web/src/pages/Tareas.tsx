import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KanbanSquare, List, MessageSquare, Plus, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useUsuariosBasico } from '../lib/datos';
import { ESTADOS_TAREA, PRIORIDADES } from '../lib/formato';
import { Boton, Cabecera, Cargando, Dep, Input, Mapa, Select, Tarjeta, cx, useAviso } from '../components/ui';
import { SelectorDepartamento } from '../components/selectores';
import { ListaTareas, ModalTarea } from '../components/tareas';
import { FechaLimite } from '../components/expedientes';

const COLUMNAS = Object.keys(ESTADOS_TAREA);
const BORDE: Record<string, string> = { urgente: 'border-l-red-500', alta: 'border-l-orange-500', media: 'border-l-sky-500', baja: 'border-l-slate-300' };

function Kanban({ filtros }: { filtros: Record<string, any> }) {
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [abierta, setAbierta] = useState<number | null | undefined>(undefined);
  const [nuevaEstado, setNuevaEstado] = useState('pendiente');
  const [arrastrando, setArrastrando] = useState<any>(null);
  const [sobre, setSobre] = useState<{ col: string; i: number } | null>(null);
  const clave = ['tareas', 'kanban', filtros];
  const { data = [], isLoading } = useQuery({ queryKey: clave, queryFn: () => api.get<any[]>(`/tareas${qs({ ...filtros, ocultar_completadas_antiguas: 'true' })}`) });
  if (isLoading) return <Cargando />;
  const soltar = async (col: string, i: number) => {
    const t = arrastrando; setArrastrando(null); setSobre(null);
    if (!t) return;
    // Actualización optimista
    qc.setQueryData<any[]>(clave, (prev = []) => prev.map((x) => (x.id === t.id ? { ...x, estado: col, orden: i - 0.5 } : x)));
    try { await api.post(`/tareas/${t.id}/mover`, { estado: col, orden: i }); } catch (e) { aviso.error(e); } finally { void qc.invalidateQueries({ queryKey: ['tareas'] }); }
  };
  return (
    <div className="scroll-fino grid gap-3 overflow-x-auto pb-2 md:grid-cols-2 xl:grid-cols-4">
      {COLUMNAS.map((col) => {
        const items = data.filter((t) => t.estado === col).sort((a, b) => a.orden - b.orden);
        return (
          <div key={col} className={cx('flex min-h-[300px] flex-col rounded-xl bg-slate-100 p-2', sobre?.col === col && 'ring-2 ring-marca-500')}
            onDragOver={(e) => { e.preventDefault(); if (sobre?.col !== col || sobre.i !== items.length) setSobre({ col, i: items.length }); }}
            onDrop={(e) => { e.preventDefault(); void soltar(col, sobre?.col === col ? sobre.i : items.length); }}>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Mapa mapa={ESTADOS_TAREA} valor={col} /><span className="text-xs text-slate-500">{items.length}</span></span>
              {puede('escribir') && <button className="rounded p-1 text-slate-500 hover:bg-white" onClick={() => { setNuevaEstado(col); setAbierta(null); }} aria-label="Nueva tarea"><Plus className="size-4" /></button>}
            </div>
            <div className="flex flex-1 flex-col gap-2">
              {items.map((t, i) => (
                <div key={t.id} draggable={puede('escribir')} onDragStart={() => setArrastrando(t)} onDragEnd={() => { setArrastrando(null); setSobre(null); }}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); if (sobre?.col !== col || sobre.i !== i) setSobre({ col, i }); }}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void soltar(col, i); }}
                  onClick={() => setAbierta(t.id)}
                  className={cx('cursor-pointer rounded-lg border border-l-4 border-slate-200 bg-white p-2.5 text-sm shadow-sm hover:shadow', BORDE[t.prioridad],
                    arrastrando?.id === t.id && 'opacity-40', sobre?.col === col && sobre.i === i && arrastrando && 'mt-6')}>
                  <div className={cx('font-medium', t.estado === 'completada' && 'text-slate-400 line-through')}>{t.titulo}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    {t.expediente_numero && <button onClick={(e) => { e.stopPropagation(); nav(`/expedientes/${t.expediente_id}`); }} className="flex items-center gap-1 hover:underline"><Dep codigo={t.departamento_codigo} color={t.departamento_color} />{t.expediente_numero}</button>}
                    {t.cliente && <span className="truncate">{t.cliente}</span>}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">{t.responsable ?? 'Sin asignar'}</span>
                    <span className="flex items-center gap-2">{t.comentarios > 0 && <span className="flex items-center gap-0.5 text-slate-400"><MessageSquare className="size-3" />{t.comentarios}</span>}{t.fecha_limite && t.estado !== 'completada' && <FechaLimite fecha={t.fecha_limite} />}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <ModalTarea abierto={abierta !== undefined} id={abierta} onCerrar={() => setAbierta(undefined)} inicial={{ estado: nuevaEstado }} />
    </div>
  );
}

export default function Tareas() {
  const { usuario } = useAuth();
  const { data: usuarios = [] } = useUsuariosBasico();
  const [vista, setVista] = useState<'kanban' | 'lista'>('kanban');
  const [f, setF] = useState<Record<string, any>>({ responsable_id: usuario?.rol === 'empleado' ? usuario.id : '' });
  return (
    <div>
      <Cabecera titulo="Tareas" subtitulo="Gestión interna del trabajo: arrastre las tarjetas para cambiar su estado"
        acciones={<div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
          <button onClick={() => setVista('kanban')} className={cx('flex items-center gap-1 rounded-md px-3 py-1', vista === 'kanban' ? 'bg-marca-700 text-white' : 'text-slate-600')}><KanbanSquare className="size-4" />Kanban</button>
          <button onClick={() => setVista('lista')} className={cx('flex items-center gap-1 rounded-md px-3 py-1', vista === 'lista' ? 'bg-marca-700 text-white' : 'text-slate-600')}><List className="size-4" />Listado</button>
        </div>} />
      <Tarjeta className="mb-4">
        <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input className="pl-8" placeholder="Buscar tarea, cliente o expediente…" value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <Select value={f.responsable_id ?? ''} onChange={(e) => setF({ ...f, responsable_id: e.target.value })} vacio="Todos los responsables" opciones={usuarios.map((u: any) => [u.id, u.nombre])} />
          <SelectorDepartamento valor={f.departamento_id} onCambio={(v) => setF({ ...f, departamento_id: v })} />
          <Select value={f.prioridad ?? ''} onChange={(e) => setF({ ...f, prioridad: e.target.value })} vacio="Todas las prioridades" opciones={Object.entries(PRIORIDADES).map(([k, v]) => [k, v.t])} />
          {vista === 'lista' && <div className="flex items-center gap-4 text-sm lg:col-span-5">
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-marca-700" checked={f.pendientes === 'true'} onChange={(e) => setF({ ...f, pendientes: e.target.checked ? 'true' : '' })} />Solo pendientes</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-marca-700" checked={f.vencidas === 'true'} onChange={(e) => setF({ ...f, vencidas: e.target.checked ? 'true' : '' })} />Solo vencidas</label>
          </div>}
        </div>
      </Tarjeta>
      {vista === 'kanban' ? <Kanban filtros={f} /> : <Tarjeta><ListaTareas filtros={f} /></Tarjeta>}
    </div>
  );
}
