import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { diasHasta, fFecha } from '../lib/formato';
import { Boton, Cargando, Insignia, Paginador, Tabla, cx, useAviso } from './ui';
import { ModalFormulario, type DefCampo } from './Formulario';

export const DISTINTIVOS: Record<string, { t: string; c: string }> = {
  '0': { t: 'CERO', c: 'bg-blue-100 text-blue-800' }, ECO: { t: 'ECO', c: 'bg-teal-100 text-teal-800' },
  C: { t: 'C', c: 'bg-green-100 text-green-800' }, B: { t: 'B', c: 'bg-yellow-100 text-yellow-800' }, SIN: { t: 'Sin distintivo', c: 'bg-slate-100 text-slate-600' },
};
const TIPOS = ['Turismo', 'Motocicleta', 'Ciclomotor', 'Furgoneta', 'Camión', 'Autobús', 'Tractor agrícola', 'Remolque', 'Semirremolque', 'Quad / ATV', 'Autocaravana', 'Otro'];

const CAMPOS = (clienteFijo: boolean): DefCampo[] => [
  { nombre: 'matricula', etiqueta: 'Matrícula', requerido: true, ancho: 1, placeholder: '1234BCD' },
  { nombre: 'marca', etiqueta: 'Marca', ancho: 1 },
  { nombre: 'modelo', etiqueta: 'Modelo', ancho: 1 },
  { nombre: 'bastidor', etiqueta: 'Nº de bastidor (VIN)', ancho: 2, ayuda: '17 caracteres, sin I, O ni Q' },
  { nombre: 'tipo_vehiculo', etiqueta: 'Tipo de vehículo', tipo: 'select', ancho: 1, opciones: TIPOS.map((t) => [t, t]) },
  { nombre: 'fecha_primera_matriculacion', etiqueta: '1ª matriculación', tipo: 'date', ancho: 1 },
  { nombre: 'fecha_itv', etiqueta: 'Próxima ITV', tipo: 'date', ancho: 1, ayuda: 'Genera aviso de vencimiento' },
  { nombre: 'distintivo_ambiental', etiqueta: 'Distintivo ambiental', tipo: 'select', ancho: 1, opciones: Object.entries(DISTINTIVOS).map(([k, v]) => [k, v.t]) },
  ...(clienteFijo ? [] : [{ nombre: 'cliente_id', etiqueta: 'Cliente vinculado', tipo: 'cliente' as const, ancho: 3 as const }]),
  { nombre: 'titular_actual', etiqueta: 'Titular actual', ancho: 3, ayuda: 'Por defecto, el cliente vinculado' } as DefCampo,
  { nombre: 'titular_anterior', etiqueta: 'Titular anterior', ancho: 3 } as DefCampo,
  { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
];

export function ModalVehiculo({ abierto, onCerrar, vehiculo, clienteId }: { abierto: boolean; onCerrar: () => void; vehiculo?: any; clienteId?: number }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const aviso = useAviso();
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo={vehiculo ? `Editar vehículo ${vehiculo.matricula}` : 'Nuevo vehículo'} ancho="max-w-3xl"
      campos={CAMPOS(!!clienteId)} inicial={vehiculo ?? { cliente_id: clienteId }}
      onGuardar={async (v) => {
        const d: any = { ...v };
        for (const k of ['id', 'cliente', 'cliente_codigo', 'expedientes', 'created_at', 'updated_at']) delete d[k];
        if (vehiculo) { await api.put(`/vehiculos/${vehiculo.id}`, d); aviso.ok('Vehículo actualizado'); }
        else { const r = await api.post('/vehiculos', { ...d, cliente_id: d.cliente_id ?? clienteId }); aviso.ok('Vehículo registrado'); if (!clienteId) nav(`/trafico/vehiculos/${r.id}`); }
        void qc.invalidateQueries();
      }} />
  );
}

export const FechaItv = ({ fecha }: { fecha?: string | null }) => {
  if (!fecha) return <span className="text-slate-400">—</span>;
  const d = diasHasta(fecha)!;
  return <span className={cx(d < 0 && 'font-semibold text-red-700', d >= 0 && d <= 30 && 'font-semibold text-orange-600')}>{fFecha(fecha)}{d < 0 ? ' (caducada)' : d <= 30 ? ` (${d} d)` : ''}</span>;
};

export function TablaVehiculos({ filtros, clienteId }: { filtros: Record<string, any>; clienteId?: number }) {
  const { puede } = useAuth();
  const nav = useNavigate();
  const [pagina, setPagina] = useState(1);
  const [nuevo, setNuevo] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['vehiculos', filtros, pagina], queryFn: () => api.get<any>(`/vehiculos${qs({ ...filtros, pagina, por_pagina: 50 })}`) });
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setNuevo(true)}>Nuevo vehículo</Boton></div>}
      {isLoading ? <Cargando /> : <>
        <Tabla filas={data.datos} vacio="No hay vehículos" onFila={(v) => nav(`/trafico/vehiculos/${v.id}`)} columnas={[
          { clave: 'matricula', titulo: 'Matrícula', render: (v) => <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs font-bold tracking-wider">{v.matricula}</span> },
          { clave: 'vehiculo', titulo: 'Vehículo', render: (v) => <div><div className="font-medium">{[v.marca, v.modelo].filter(Boolean).join(' ')}</div><div className="text-xs text-slate-500">{v.tipo_vehiculo}{v.bastidor && ` · ${v.bastidor}`}</div></div> },
          ...(clienteId ? [] : [{ clave: 'cliente', titulo: 'Cliente / titular', oculta: 'md' as const, render: (v: any) => <span className="text-xs">{v.cliente ?? '—'}{v.titular_actual && v.titular_actual !== v.cliente && <><br /><span className="text-slate-500">Titular: {v.titular_actual}</span></>}</span> }]),
          { clave: 'matr', titulo: '1ª matric.', oculta: 'lg', render: (v) => fFecha(v.fecha_primera_matriculacion) },
          { clave: 'itv', titulo: 'ITV', render: (v) => <FechaItv fecha={v.fecha_itv} /> },
          { clave: 'dist', titulo: 'Distintivo', oculta: 'sm', render: (v) => v.distintivo_ambiental ? <Insignia className={DISTINTIVOS[v.distintivo_ambiental]?.c}>{DISTINTIVOS[v.distintivo_ambiental]?.t}</Insignia> : '—' },
          { clave: 'exp', titulo: 'Exp.', className: 'text-center', render: (v) => v.expedientes },
        ]} />
        <Paginador pagina={pagina} total={data.total} porPagina={50} onPagina={setPagina} />
      </>}
      <ModalVehiculo abierto={nuevo} onCerrar={() => setNuevo(false)} clienteId={clienteId} />
    </div>
  );
}
