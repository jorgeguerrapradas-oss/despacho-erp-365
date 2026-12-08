import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, Pencil, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_EXPEDIENTE, fFecha } from '../lib/formato';
import { Boton, Cabecera, Cargando, ErrorCaja, Input, Insignia, Mapa, Pestanas, Tabla, Tarjeta, useAviso, useConfirmar } from '../components/ui';
import { PaginaDepartamento } from '../components/departamento';
import { DISTINTIVOS, FechaItv, ModalVehiculo, TablaVehiculos } from '../components/vehiculos';
import { PanelDocumentos } from '../components/documentos';
import { ListaVencimientos } from '../components/vencimientos';
import { ModalExpediente } from '../components/expedientes';
import { useDepartamento } from '../lib/datos';

function Vehiculos({ itv }: { itv?: boolean }) {
  const [q, setQ] = useState('');
  return (
    <Tarjeta>
      <div className="border-b border-slate-100 p-3"><div className="relative max-w-md"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" />
        <Input className="pl-8" placeholder="Matrícula, bastidor, marca, modelo o titular…" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      {itv && <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">Vehículos con ITV caducada o que caduca en los próximos 60 días. La periodicidad depende de la categoría y antigüedad del vehículo (art. 6 RD 920/2017).</p>}
      <TablaVehiculos filtros={{ q, ...(itv ? { itv_dias: 60, orden: 'itv', dir: 'asc' } : {}) }} />
    </Tarjeta>
  );
}

export default function Trafico() {
  return (
    <PaginaDepartamento codigo="TRA" subtitulo="Transferencias, matriculaciones, bajas, duplicados, canjes, notificaciones de venta, distintivos, multas e ITV"
      ocultar={['fecha_apertura']}
      pestanas={[
        { id: 'vehiculos', titulo: 'Vehículos', contenido: () => <Vehiculos /> },
        { id: 'itv', titulo: 'ITV próximas', contenido: () => <Vehiculos itv /> },
      ]} />
  );
}

export function VehiculoFicha() {
  const { id } = useParams();
  const vid = Number(id);
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const dep = useDepartamento('TRA');
  const [pestana, setPestana] = useState('expedientes');
  const [editar, setEditar] = useState(false);
  const [nuevoExp, setNuevoExp] = useState(false);
  const { data: v, isLoading, error } = useQuery({ queryKey: ['vehiculo', id], queryFn: () => api.get<any>(`/vehiculos/${id}`) });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar vehículo', mensaje: 'Solo pueden eliminarse vehículos sin expedientes ni documentos. ¿Continuar?', peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/vehiculos/${vid}`); aviso.ok('Vehículo eliminado'); void qc.invalidateQueries(); nav('/trafico?pestana=vehiculos'); } catch (e) { aviso.error(e); }
  };
  const datos: [string, React.ReactNode][] = [
    ['Marca y modelo', [v.marca, v.modelo].filter(Boolean).join(' ')], ['Tipo de vehículo', v.tipo_vehiculo], ['Nº de bastidor', <span className="font-mono text-xs">{v.bastidor}</span>],
    ['Primera matriculación', fFecha(v.fecha_primera_matriculacion)], ['ITV', <FechaItv fecha={v.fecha_itv} />],
    ['Distintivo ambiental', v.distintivo_ambiental && <Insignia className={DISTINTIVOS[v.distintivo_ambiental]?.c}>{DISTINTIVOS[v.distintivo_ambiental]?.t}</Insignia>],
    ['Cliente vinculado', v.cliente_id && <Link className="text-marca-700 hover:underline" to={`/clientes/${v.cliente_id}`}>{v.cliente}</Link>],
    ['Titular actual', v.titular_actual], ['Titular anterior', v.titular_anterior],
  ];
  return (
    <div>
      <Cabecera color={dep?.color} titulo={<span className="rounded border-2 border-slate-800 bg-white px-2 font-mono tracking-widest">{v.matricula}</span>} subtitulo={[v.marca, v.modelo].filter(Boolean).join(' ')}
        acciones={<>
          {puede('escribir') && <Boton icono={<FolderPlus className="size-4" />} onClick={() => setNuevoExp(true)}>Nuevo trámite</Boton>}
          {puede('escribir') && <Boton variante="secundario" icono={<Pencil className="size-4" />} onClick={() => setEditar(true)}>Editar</Boton>}
          {puede('eliminar') && <Boton variante="fantasma" onClick={eliminar}><Trash2 className="size-4 text-red-600" /></Boton>}
        </>} />
      <Tarjeta className="mb-5">
        <dl className="grid gap-4 p-4 sm:grid-cols-3 lg:grid-cols-5">
          {datos.map(([k, val]) => <div key={k}><dt className="text-xs font-medium text-slate-500">{k}</dt><dd className="mt-0.5 text-sm">{val || <span className="text-slate-400">—</span>}</dd></div>)}
        </dl>
        {v.observaciones && <p className="whitespace-pre-wrap border-t border-slate-100 p-4 text-sm text-slate-700">{v.observaciones}</p>}
      </Tarjeta>
      <Pestanas activa={pestana} onCambio={setPestana} pestanas={[{ id: 'expedientes', titulo: 'Expedientes', n: v.expedientes.length }, { id: 'documentos', titulo: 'Documentación' }, { id: 'vencimientos', titulo: 'Vencimientos' }]} />
      {pestana === 'expedientes' && <Tarjeta><Tabla filas={v.expedientes} vacio="Sin expedientes" onFila={(e) => nav(`/expedientes/${e.id}`)} columnas={[
        { clave: 'numero', titulo: 'Expediente', render: (e) => <span className="font-mono text-xs font-semibold">{e.numero}</span> },
        { clave: 'asunto', titulo: 'Trámite', render: (e) => <div><div className="font-medium">{e.asunto}</div><div className="text-xs text-slate-500">{e.tipo_tramite}</div></div> },
        { clave: 'cliente', titulo: 'Cliente', oculta: 'md' },
        { clave: 'fecha_apertura', titulo: 'Apertura', render: (e) => fFecha(e.fecha_apertura) },
        { clave: 'fin', titulo: 'Finalización', oculta: 'sm', render: (e) => fFecha(e.fecha_finalizacion) || '—' },
        { clave: 'estado', titulo: 'Estado', render: (e) => <Mapa mapa={ESTADOS_EXPEDIENTE} valor={e.estado} /> },
      ]} /></Tarjeta>}
      {pestana === 'documentos' && <Tarjeta><PanelDocumentos filtros={{ vehiculo_id: vid }} contexto={{ vehiculo_id: vid, cliente_id: v.cliente_id ?? undefined }} /></Tarjeta>}
      {pestana === 'vencimientos' && <Tarjeta><ListaVencimientos filtros={{ vehiculo_id: vid }} inicial={{ vehiculo_id: vid, cliente_id: v.cliente_id, departamento_id: dep?.id, tipo: 'itv' }} /></Tarjeta>}
      <ModalVehiculo abierto={editar} onCerrar={() => setEditar(false)} vehiculo={v} />
      <ModalExpediente abierto={nuevoExp} onCerrar={() => setNuevoExp(false)} inicial={{ cliente_id: v.cliente_id, vehiculo_id: vid, departamento_id: dep?.id }} />
    </div>
  );
}
