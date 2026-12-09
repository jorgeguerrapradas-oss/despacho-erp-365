import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Plus } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { TIPOS_VENCIMIENTO, fFecha, hoyISO } from '../lib/formato';
import { Boton, Cargando, Insignia, Tabla, cx, useAviso, useConfirmar } from './ui';
import { ModalFormulario, type DefCampo } from './Formulario';

export const AVISOS = [30, 15, 7, 3, 1];

function SelectorAvisos({ valor = [], onCambio }: { valor: number[]; onCambio: (v: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {[...AVISOS, 0].map((d) => {
        const on = valor.includes(d);
        return <button type="button" key={d} onClick={() => onCambio(on ? valor.filter((x) => x !== d) : [...valor, d].sort((a, b) => b - a))}
          className={cx('rounded-full border px-2.5 py-0.5 text-xs', on ? 'border-marca-700 bg-marca-700 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>{d === 0 ? 'El mismo día' : `${d} día${d > 1 ? 's' : ''} antes`}</button>;
      })}
    </div>
  );
}

/** Alta o edición de un vencimiento / cita / recordatorio, con avisos configurables y destinatarios. */
export function ModalVencimiento({ abierto, onCerrar, evento, inicial }: { abierto: boolean; onCerrar: () => void; evento?: any; inicial?: Record<string, any> }) {
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { puede } = useAuth();
  const automatico = evento && evento.origen && evento.origen !== 'manual';
  const campos: DefCampo[] = [
    { nombre: 'titulo', etiqueta: 'Título', requerido: true, ancho: 3, disabled: automatico },
    { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', requerido: true, ancho: 1, disabled: automatico, opciones: Object.entries(TIPOS_VENCIMIENTO).filter(([k]) => k !== 'tarea').map(([k, v]) => [k, v.t]) },
    { nombre: 'fecha', etiqueta: 'Fecha', tipo: 'date', requerido: true, ancho: 1, disabled: automatico },
    { nombre: 'hora', etiqueta: 'Hora', tipo: 'time', ancho: 1, disabled: automatico },
    { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', ancho: 3 },
    ...(evento ? [] : [
      { nombre: 'cliente_id', etiqueta: 'Cliente', tipo: 'cliente' as const, ancho: 3 as const },
      { nombre: 'expediente_id', etiqueta: 'Expediente', tipo: 'expediente' as const, ancho: 3 as const },
      { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento' as const, vacio: 'General (todo el despacho)' },
    ]),
    { nombre: 'critico', etiqueta: 'Crítico (se destaca en el panel)', tipo: 'checkbox', ancho: 1 },
    ...(evento ? [{ nombre: 'completado', etiqueta: 'Completado', tipo: 'checkbox' as const, ancho: 1 as const }] : []),
    { nombre: 'destinatarios', etiqueta: 'Avisar a (vacío = a mí)', tipo: 'usuarios', ancho: 3 },
  ];
  const ini = evento
    ? { ...evento, hora: evento.hora?.slice(0, 5) ?? '', destinatarios: (evento.destinatarios ?? []).map((d: any) => d.id), fecha: String(evento.fecha).slice(0, 10) }
    : { tipo: 'cita', fecha: hoyISO(), avisos_dias: [7, 1], destinatarios: [], ...inicial };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar vencimiento', mensaje: `¿Eliminar «${evento.titulo}»?`, peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/calendario/vencimientos/${evento.id}`); aviso.ok('Vencimiento eliminado'); void qc.invalidateQueries(); onCerrar(); } catch (e) { aviso.error(e); }
  };
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo={evento ? (automatico ? 'Vencimiento automático' : 'Editar vencimiento') : 'Nuevo vencimiento o cita'} campos={campos} inicial={ini}
      antes={automatico && <p className="rounded-lg bg-sky-50 p-3 text-xs text-sky-900">Generado automáticamente ({evento.origen}). La fecha se modifica en su origen; aquí puede ajustar los avisos, los destinatarios o marcarlo como completado.</p>}
      despues={(v, set) => <>
        <div><span className="mb-1 block text-xs font-medium text-slate-600">Avisos previos</span><SelectorAvisos valor={v.avisos_dias ?? []} onCambio={(x) => set('avisos_dias', x)} /></div>
        {evento && !automatico && puede('escribir') && <div className="text-right"><Boton type="button" tam="sm" variante="fantasma" className="text-red-600" onClick={eliminar}>Eliminar vencimiento</Boton></div>}
      </>}
      onGuardar={async (v) => {
        const d: any = { titulo: v.titulo, tipo: v.tipo, fecha: v.fecha, hora: v.hora || null, descripcion: v.descripcion, critico: !!v.critico, avisos_dias: v.avisos_dias ?? [], destinatarios: v.destinatarios ?? [] };
        if (evento) {
          if (automatico) { delete d.titulo; delete d.tipo; delete d.fecha; delete d.hora; }
          d.completado = !!v.completado;
          await api.put(`/calendario/vencimientos/${evento.id}`, d);
          aviso.ok('Vencimiento actualizado');
        } else {
          await api.post('/calendario/vencimientos', { ...d, cliente_id: v.cliente_id, expediente_id: v.expediente_id, departamento_id: v.departamento_id, vehiculo_id: v.vehiculo_id, trabajador_id: v.trabajador_id });
          aviso.ok('Vencimiento creado');
        }
        void qc.invalidateQueries();
      }} />
  );
}

/** Vencimientos y recordatorios vinculados a un expediente, cliente, vehículo o trabajador. */
export function ListaVencimientos({ filtros, inicial }: { filtros: Record<string, any>; inicial?: Record<string, any> }) {
  const { puede } = useAuth();
  const [abierto, setAbierto] = useState<any>(undefined);
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data, isLoading } = useQuery({ queryKey: ['calendario', 'lista', filtros], queryFn: () => api.get<any[]>(`/calendario${qs({ desde: '2000-01-01', hasta: '2100-12-31', tipo: Object.keys(TIPOS_VENCIMIENTO).filter((k) => k !== 'tarea').join(','), ...filtros })}`) });
  const completar = async (v: any) => { try { await api.put(`/calendario/vencimientos/${v.id}`, { completado: !v.completado }); void qc.invalidateQueries(); } catch (e) { aviso.error(e); } };
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setAbierto(null)}>Nuevo recordatorio</Boton></div>}
      {isLoading ? <Cargando /> : (
        <Tabla filas={data ?? []} vacio="No hay vencimientos ni recordatorios" onFila={setAbierto} columnas={[
          { clave: 'fecha', titulo: 'Fecha', render: (v) => {
            const pasado = !v.completado && String(v.fecha).slice(0, 10) < hoyISO();
            return <span className={cx(pasado && 'font-semibold text-red-700')}>{pasado && <AlertTriangle className="mr-1 inline size-3.5" />}{fFecha(v.fecha)}{v.hora && ` ${v.hora.slice(0, 5)}`}</span>;
          } },
          { clave: 'titulo', titulo: 'Vencimiento', render: (v) => <div className={v.completado ? 'text-slate-400 line-through' : ''}><span className="font-medium">{v.titulo}</span>{v.critico && <Insignia className="ml-1 bg-red-100 text-red-700">crítico</Insignia>}</div> },
          { clave: 'tipo', titulo: 'Tipo', oculta: 'sm', render: (v) => <Insignia color={TIPOS_VENCIMIENTO[v.tipo]?.c}>{TIPOS_VENCIMIENTO[v.tipo]?.t ?? v.tipo}</Insignia> },
          { clave: 'avisos', titulo: 'Avisos', oculta: 'md', render: (v) => <span className="flex items-center gap-1 text-xs text-slate-500"><BellRing className="size-3" />{(v.avisos_dias ?? []).join(', ')} d · {(v.destinatarios ?? []).map((d: any) => d.nombre).join(', ')}</span> },
          { clave: 'ok', titulo: '', render: (v) => puede('escribir') && <Boton tam="sm" variante={v.completado ? 'secundario' : 'exito'} icono={<CheckCircle2 className="size-3.5" />} onClick={(e) => { e.stopPropagation(); void completar(v); }}>{v.completado ? 'Reabrir' : 'Completar'}</Boton> },
        ]} />
      )}
      <ModalVencimiento abierto={abierto !== undefined} onCerrar={() => setAbierto(undefined)} evento={abierto ?? undefined} inicial={inicial} />
    </div>
  );
}
