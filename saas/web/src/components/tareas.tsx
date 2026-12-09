import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Plus, Trash2, Send, Bell } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_TAREA, PRIORIDADES, fFecha, fFechaHora } from '../lib/formato';
import { Boton, Cargando, Dep, Insignia, Mapa, Modal, Tabla, Textarea, useAviso, useConfirmar } from './ui';
import { CamposFormulario, type DefCampo } from './Formulario';
import { FechaLimite } from './expedientes';

const CAMPOS: DefCampo[] = [
  { nombre: 'titulo', etiqueta: 'Título', requerido: true, ancho: 3 },
  { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', ancho: 3 },
  { nombre: 'cliente_id', etiqueta: 'Cliente relacionado', tipo: 'cliente', ancho: 3 },
  { nombre: 'expediente_id', etiqueta: 'Expediente relacionado', tipo: 'expediente', ancho: 3 },
  { nombre: 'responsable_id', etiqueta: 'Responsable', tipo: 'usuario', vacio: 'Yo mismo' },
  { nombre: 'fecha_limite', etiqueta: 'Fecha límite', tipo: 'date' },
  { nombre: 'prioridad', etiqueta: 'Prioridad', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(PRIORIDADES).map(([k, v]) => [k, v.t]) },
  { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(ESTADOS_TAREA).map(([k, v]) => [k, v.t]) },
  { nombre: 'recordatorio_at', etiqueta: 'Recordatorio', tipo: 'datetime', ancho: 1, ayuda: 'Se enviará un aviso al responsable' },
];

export function ModalTarea({ abierto, onCerrar, id, inicial }: { abierto: boolean; onCerrar: () => void; id?: number | null; inicial?: Record<string, any> }) {
  const [v, setV] = useState<Record<string, any>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [comentario, setComentario] = useState('');
  const [guardando, setGuardando] = useState(false);
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { puede, usuario } = useAuth();
  const { data: tarea, refetch } = useQuery({ queryKey: ['tarea', id], queryFn: () => api.get<any>(`/tareas/${id}`), enabled: !!id && abierto });
  useEffect(() => {
    if (!abierto) return;
    setErrores({}); setComentario('');
    if (!id) setV({ prioridad: 'media', estado: 'pendiente', ...inicial });
  }, [abierto, id]); // eslint-disable-line
  useEffect(() => {
    if (tarea) setV({ ...tarea, recordatorio_at: tarea.recordatorio_at ? new Date(tarea.recordatorio_at).toISOString().slice(0, 16) : '' });
  }, [tarea]);
  const guardar = async () => {
    if (!v.titulo) { setErrores({ titulo: 'Campo obligatorio' }); return; }
    setGuardando(true);
    const datos = { titulo: v.titulo, descripcion: v.descripcion, cliente_id: v.cliente_id, expediente_id: v.expediente_id, responsable_id: v.responsable_id,
      fecha_limite: v.fecha_limite, prioridad: v.prioridad, estado: v.estado, recordatorio_at: v.recordatorio_at ? new Date(v.recordatorio_at).toISOString() : '' };
    try {
      if (id) await api.put(`/tareas/${id}`, datos); else await api.post('/tareas', datos);
      aviso.ok(id ? 'Tarea actualizada' : 'Tarea creada');
      void qc.invalidateQueries(); onCerrar();
    } catch (e: any) { if (e.campos) setErrores(Object.fromEntries(e.campos.map((c: any) => [c.campo, c.mensaje]))); aviso.error(e); } finally { setGuardando(false); }
  };
  const comentar = async () => {
    if (!comentario.trim()) return;
    try { await api.post(`/tareas/${id}/comentarios`, { texto: comentario }); setComentario(''); void refetch(); } catch (e) { aviso.error(e); }
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar tarea', mensaje: '¿Eliminar esta tarea?', peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/tareas/${id}`); aviso.ok('Tarea eliminada'); void qc.invalidateQueries(); onCerrar(); } catch (e) { aviso.error(e); }
  };
  const editable = puede('escribir');
  return (
    <Modal abierto={abierto} onCerrar={onCerrar} titulo={id ? 'Tarea' : 'Nueva tarea'} ancho="max-w-2xl"
      pie={<>
        {id && editable && (tarea?.creado_por === usuario?.id || puede('eliminar')) && <Boton variante="fantasma" className="mr-auto text-red-700" icono={<Trash2 className="size-4" />} onClick={eliminar}>Eliminar</Boton>}
        <Boton variante="secundario" onClick={onCerrar}>Cerrar</Boton>{editable && <Boton onClick={guardar} cargando={guardando}>Guardar</Boton>}
      </>}>
      <CamposFormulario campos={CAMPOS.map((c) => ({ ...c, disabled: !editable }))} valores={v} set={(k, val) => setV((x) => ({ ...x, [k]: val }))} errores={errores} />
      {id && tarea && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="mb-2 text-xs text-slate-500">Creada por {tarea.creado_por_nombre ?? 'el sistema'} el {fFechaHora(tarea.created_at)}{tarea.origen === 'automatica' && ' (automatización)'}</p>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><MessageSquare className="size-4" />Comentarios</h4>
          <ul className="mb-3 space-y-2">
            {tarea.lista_comentarios.map((c: any) => <li key={c.id} className="rounded-lg bg-slate-50 p-2 text-sm"><p>{c.texto}</p><p className="text-xs text-slate-500">{c.usuario} · {fFechaHora(c.created_at)}</p></li>)}
            {!tarea.lista_comentarios.length && <li className="text-xs text-slate-500">Sin comentarios</li>}
          </ul>
          {editable && <div className="flex gap-2"><Textarea rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Escribir un comentario…" /><Boton onClick={comentar} icono={<Send className="size-4" />} /></div>}
        </div>
      )}
    </Modal>
  );
}

export function ListaTareas({ filtros, nuevaInicial }: { filtros: Record<string, any>; nuevaInicial?: Record<string, any> }) {
  const [abierta, setAbierta] = useState<number | null | undefined>(undefined);
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data, isLoading } = useQuery({ queryKey: ['tareas', filtros], queryFn: () => api.get<any[]>(`/tareas${qs(filtros)}`) });
  const completar = async (t: any) => {
    try { await api.put(`/tareas/${t.id}`, { estado: t.estado === 'completada' ? 'pendiente' : 'completada' }); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setAbierta(null)}>Nueva tarea</Boton></div>}
      {isLoading ? <Cargando /> : (
        <Tabla filas={data ?? []} vacio="No hay tareas" onFila={(t) => setAbierta(t.id)} columnas={[
          { clave: 'check', titulo: '', className: 'w-8', render: (t) => <input type="checkbox" className="size-4 accent-emerald-600" checked={t.estado === 'completada'} disabled={!puede('escribir')}
            onClick={(e) => e.stopPropagation()} onChange={() => completar(t)} aria-label="Completar" /> },
          { clave: 'titulo', titulo: 'Tarea', render: (t) => (
            <div><span className={t.estado === 'completada' ? 'text-slate-400 line-through' : 'font-medium'}>{t.titulo}</span>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                {t.expediente_numero && <button className="flex items-center gap-1 hover:underline" onClick={(e) => { e.stopPropagation(); nav(`/expedientes/${t.expediente_id}`); }}><Dep codigo={t.departamento_codigo} color={t.departamento_color} />{t.expediente_numero}</button>}
                {t.cliente && <span>{t.cliente}</span>}{t.comentarios > 0 && <span className="flex items-center gap-0.5"><MessageSquare className="size-3" />{t.comentarios}</span>}
                {t.recordatorio_at && <Bell className="size-3" />}{t.origen === 'automatica' && <Insignia className="bg-orange-50 text-orange-700">automática</Insignia>}
              </div></div>) },
          { clave: 'responsable', titulo: 'Responsable', oculta: 'md' },
          { clave: 'prioridad', titulo: 'Prioridad', oculta: 'sm', render: (t) => <Mapa mapa={PRIORIDADES} valor={t.prioridad} /> },
          { clave: 'estado', titulo: 'Estado', render: (t) => <Mapa mapa={ESTADOS_TAREA} valor={t.estado} /> },
          { clave: 'fecha_limite', titulo: 'Fecha límite', render: (t) => t.estado === 'completada' ? <span className="text-xs text-slate-400">{fFecha(t.fecha_limite)}</span> : <FechaLimite fecha={t.fecha_limite} /> },
        ]} />
      )}
      <ModalTarea abierto={abierta !== undefined} id={abierta} onCerrar={() => setAbierta(undefined)} inicial={nuevaInicial} />
    </div>
  );
}
