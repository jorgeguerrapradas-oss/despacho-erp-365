import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fFecha } from '../lib/formato';
import { Boton, Cargando, Insignia, Tabla, useAviso, useConfirmar } from './ui';
import { ModalFormulario } from './Formulario';

export const useObligaciones = () => useQuery({ queryKey: ['obligaciones'], queryFn: () => api.get<any[]>('/fiscal/obligaciones'), staleTime: 120_000 });

/** Obligaciones fiscales asignadas a clientes (de uno o de todos). */
export function ObligacionesCliente({ clienteId }: { clienteId?: number }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [nueva, setNueva] = useState(false);
  const [editar, setEditar] = useState<any>(null);
  const { data: obls = [] } = useObligaciones();
  const { data, isLoading } = useQuery({ queryKey: ['cliente-obligaciones', clienteId], queryFn: () => api.get<any[]>(`/fiscal/cliente-obligaciones${qs({ cliente_id: clienteId })}`) });
  const quitar = async (o: any) => {
    if (!(await confirmar({ titulo: 'Quitar obligación', mensaje: `¿Quitar el modelo ${o.modelo} a ${o.cliente}? Si ya tiene presentaciones se desactivará, conservando el histórico.`, peligro: true }))) return;
    try { const r = await api.del(`/fiscal/cliente-obligaciones/${o.id}`); aviso.ok(r.desactivado ? 'Obligación desactivada (tiene histórico)' : 'Obligación eliminada'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setNueva(true)}>Asignar obligación</Boton></div>}
      {isLoading ? <Cargando /> : (
        <Tabla filas={data ?? []} vacio="Sin obligaciones fiscales asignadas" onFila={puede('escribir') ? setEditar : undefined} columnas={[
          { clave: 'modelo', titulo: 'Modelo', render: (o) => <span className="font-mono font-bold">{o.modelo}</span> },
          { clave: 'nombre', titulo: 'Obligación', render: (o) => <div>{o.nombre}<div className="text-xs capitalize text-slate-500">{o.periodicidad}</div></div> },
          ...(clienteId ? [] : [{ clave: 'cliente', titulo: 'Cliente', render: (o: any) => <span className="text-sm">{o.cliente}</span> }]),
          { clave: 'responsable', titulo: 'Responsable', oculta: 'sm' },
          { clave: 'desde', titulo: 'Desde', oculta: 'md', render: (o) => fFecha(o.desde) },
          { clave: 'activo', titulo: 'Estado', render: (o) => o.activo ? <Insignia className="bg-emerald-100 text-emerald-800">Activa</Insignia> : <Insignia className="bg-slate-100 text-slate-600">Inactiva</Insignia> },
          { clave: 'acc', titulo: '', render: (o) => puede('eliminar') && <Boton tam="sm" variante="fantasma" onClick={(e) => { e.stopPropagation(); void quitar(o); }}><Trash2 className="size-4 text-red-600" /></Boton> },
        ]} />
      )}
      <ModalFormulario abierto={nueva} onCerrar={() => setNueva(false)} titulo="Asignar obligación fiscal" inicial={{ cliente_id: clienteId, activo: true }}
        campos={[
          ...(clienteId ? [] : [{ nombre: 'cliente_id', etiqueta: 'Cliente', tipo: 'cliente' as const, requerido: true, ancho: 3 as const }]),
          { nombre: 'obligacion_id', etiqueta: 'Modelo / obligación', tipo: 'select', requerido: true, ancho: 3, opciones: obls.filter((o) => o.activo).map((o) => [o.id, `${o.modelo} · ${o.nombre} (${o.periodicidad})`]) },
          { nombre: 'responsable_id', etiqueta: 'Responsable', tipo: 'usuario' },
          { nombre: 'desde', etiqueta: 'Desde', tipo: 'date' },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => { await api.post('/fiscal/cliente-obligaciones', { ...v, cliente_id: v.cliente_id ?? clienteId }); aviso.ok('Obligación asignada'); void qc.invalidateQueries(); }} />
      <ModalFormulario abierto={!!editar} onCerrar={() => setEditar(null)} titulo={`Modelo ${editar?.modelo ?? ''} · ${editar?.cliente ?? ''}`}
        inicial={editar ? { responsable_id: editar.responsable_id, activo: editar.activo, desde: editar.desde, observaciones: editar.observaciones } : {}}
        campos={[
          { nombre: 'responsable_id', etiqueta: 'Responsable', tipo: 'usuario' },
          { nombre: 'desde', etiqueta: 'Desde', tipo: 'date' },
          { nombre: 'activo', etiqueta: 'Activa', tipo: 'checkbox' },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => { await api.put(`/fiscal/cliente-obligaciones/${editar.id}`, v); aviso.ok('Obligación actualizada'); void qc.invalidateQueries(); }} />
    </div>
  );
}
