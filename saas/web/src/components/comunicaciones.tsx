import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Mail, MessageCircle, Phone, Plus, Users, FileQuestion, Bell, Landmark, Repeat, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { TIPOS_COMUNICACION, fFechaHora } from '../lib/formato';
import { Boton, Cargando, Paginador, Vacio, useAviso, useConfirmar } from './ui';
import { ModalFormulario } from './Formulario';

const ICONO: Record<string, any> = { llamada: Phone, email: Mail, reunion: Users, mensaje: MessageCircle, solicitud_documentacion: FileQuestion, aviso: Bell, notificacion_administracion: Landmark };

export function ModalComunicacion({ abierto, onCerrar, contexto = {} }: { abierto: boolean; onCerrar: () => void; contexto?: Record<string, any> }) {
  const qc = useQueryClient();
  const aviso = useAviso();
  const ahora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo="Registrar comunicación" inicial={{ tipo: 'llamada', direccion: 'saliente', fecha: ahora, ...contexto }}
      campos={[
        ...(contexto.cliente_id ? [] : [{ nombre: 'cliente_id', etiqueta: 'Cliente', tipo: 'cliente' as const, requerido: true, ancho: 3 as const }]),
        ...(contexto.expediente_id ? [] : [{ nombre: 'expediente_id', etiqueta: 'Expediente (opcional)', tipo: 'expediente' as const, ancho: 3 as const }]),
        { nombre: 'tipo', etiqueta: 'Tipo', tipo: 'select', requerido: true, opciones: Object.entries(TIPOS_COMUNICACION),
          ayuda: 'Las notificaciones de la Administración avisan al responsable y fijan la fecha de notificación del expediente.' },
        { nombre: 'direccion', etiqueta: 'Dirección', tipo: 'select', requerido: true, opciones: [['saliente', 'Saliente (despacho → cliente)'], ['entrante', 'Entrante (cliente → despacho)'], ['interna', 'Interna']] },
        { nombre: 'fecha', etiqueta: 'Fecha y hora', tipo: 'datetime' },
        { nombre: 'asunto', etiqueta: 'Asunto', requerido: true, ancho: 3 },
        { nombre: 'contenido', etiqueta: 'Contenido / resumen', tipo: 'textarea', ancho: 3 },
      ]}
      onGuardar={async (v) => {
        await api.post('/comunicaciones', { ...v, fecha: v.fecha ? new Date(v.fecha).toISOString() : undefined });
        aviso.ok('Comunicación registrada');
        void qc.invalidateQueries();
      }} />
  );
}

export function PanelComunicaciones({ filtros, contexto }: { filtros: Record<string, any>; contexto?: Record<string, any> }) {
  const [abierto, setAbierto] = useState(false);
  const [pagina, setPagina] = useState(1);
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { data, isLoading } = useQuery({ queryKey: ['comunicaciones', filtros, pagina], queryFn: () => api.get<any>(`/comunicaciones${qs({ ...filtros, pagina, por_pagina: 30 })}`) });
  const eliminar = async (m: any) => {
    if (!(await confirmar({ titulo: 'Eliminar comunicación', mensaje: `¿Eliminar «${m.asunto}»?`, peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/comunicaciones/${m.id}`); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setAbierto(true)}>Registrar comunicación</Boton></div>}
      {isLoading ? <Cargando /> : !data.datos.length ? <Vacio texto="No hay comunicaciones registradas" /> : (
        <ul className="divide-y divide-slate-100">
          {data.datos.map((m: any) => {
            const I = ICONO[m.tipo] ?? MessageCircle;
            return (
              <li key={m.id} className="flex gap-3 px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700"><I className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{m.asunto}</b>
                    <span className="flex items-center gap-0.5 text-xs text-slate-500">{m.direccion === 'entrante' ? <ArrowDownLeft className="size-3" /> : m.direccion === 'saliente' ? <ArrowUpRight className="size-3" /> : <Repeat className="size-3" />}{TIPOS_COMUNICACION[m.tipo]} · {m.direccion}</span>
                  </div>
                  {m.contenido && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{m.contenido}</p>}
                  <p className="mt-1 text-xs text-slate-400">{fFechaHora(m.fecha)} · {m.usuario ?? '—'}{!filtros.cliente_id && ` · ${m.cliente}`}{m.expediente_numero && ` · ${m.expediente_numero}`}</p>
                </div>
                {puede('eliminar') && <button onClick={() => eliminar(m)} className="self-start text-slate-300 hover:text-red-600" aria-label="Eliminar"><Trash2 className="size-4" /></button>}
              </li>
            );
          })}
        </ul>
      )}
      {data && <Paginador pagina={pagina} total={data.total} porPagina={30} onPagina={setPagina} />}
      <ModalComunicacion abierto={abierto} onCerrar={() => setAbierto(false)} contexto={contexto ?? filtros} />
    </div>
  );
}
