import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useDepartamento, useTiposTramite } from '../lib/datos';
import { fEur } from '../lib/formato';
import { Boton, Cabecera, Cargando, Pestanas, Tabla, Tarjeta } from './ui';
import { ModalExpediente, TablaExpedientes } from './expedientes';
import { FiltrosExpedientes, useFiltrosUrl } from './FiltrosExpedientes';
import { CalendarioMes } from './CalendarioMes';
import { ModalVencimiento } from './vencimientos';
import type { Columna } from './ui';

/** Estructura común de las páginas de departamento: cabecera de color, pestañas y expedientes filtrados. */
export function PaginaDepartamento({ codigo, subtitulo, pestanas, kpis, columnasExtra, filtrosExtra, ocultar }: {
  codigo: string; subtitulo: string; pestanas: { id: string; titulo: string; contenido: (dep: any) => ReactNode }[]; kpis?: (dep: any) => ReactNode;
  columnasExtra?: Columna<any>[]; filtrosExtra?: (f: Record<string, string>, set: (k: string, v: string) => void) => ReactNode; ocultar?: string[];
}) {
  const dep = useDepartamento(codigo);
  const { puede } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [nuevo, setNuevo] = useState(false);
  const [evento, setEvento] = useState<any>(undefined);
  const pestana = sp.get('pestana') ?? 'expedientes';
  const { filtros, set, limpiar, activos } = useFiltrosUrl(dep ? { departamento_id: String(dep.id) } : {});
  if (!dep) return <Cargando />;
  const todas = [
    { id: 'expedientes', titulo: 'Expedientes', contenido: () => (
      <Tarjeta>
        <FiltrosExpedientes f={filtros} set={set} limpiar={limpiar} activos={activos - 1} sinDepartamento={dep.id} extra={filtrosExtra?.(filtros, set)} />
        <TablaExpedientes filtros={filtros} columnasExtra={columnasExtra} ocultar={ocultar} />
      </Tarjeta>) },
    ...pestanas,
    { id: 'calendario', titulo: 'Calendario', contenido: () => <Tarjeta className="p-4"><CalendarioMes filtros={{ departamento_id: dep.id }} onEvento={(ev) => ev.origen_evento === 'vencimiento' && setEvento(ev)} onDia={puede('escribir') ? (fecha) => setEvento({ nuevo: true, fecha }) : undefined} /></Tarjeta> },
    { id: 'tramites', titulo: 'Catálogo de trámites', contenido: () => <CatalogoTramites departamentoId={dep.id} /> },
  ];
  const activa = todas.find((p) => p.id === pestana) ?? todas[0];
  return (
    <div>
      <Cabecera titulo={dep.nombre} subtitulo={subtitulo} color={dep.color}
        acciones={puede('escribir') && <Boton icono={<Plus className="size-4" />} onClick={() => setNuevo(true)}>Nuevo expediente</Boton>} />
      {kpis && <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{kpis(dep)}</div>}
      <Pestanas pestanas={todas.map((p) => ({ id: p.id, titulo: p.titulo }))} activa={activa.id} onCambio={(p) => setSp({ pestana: p }, { replace: true })} />
      {activa.contenido(dep)}
      <ModalExpediente abierto={nuevo} onCerrar={() => setNuevo(false)} inicial={{ departamento_id: dep.id }} />
      <ModalVencimiento abierto={evento !== undefined} onCerrar={() => setEvento(undefined)} evento={evento?.nuevo ? undefined : evento}
        inicial={evento?.nuevo ? { fecha: evento.fecha, departamento_id: dep.id } : undefined} />
    </div>
  );
}

export function CatalogoTramites({ departamentoId }: { departamentoId: number }) {
  const { data = [], isLoading } = useTiposTramite();
  if (isLoading) return <Cargando />;
  return (
    <Tarjeta>
      <Tabla filas={data.filter((t: any) => t.departamento_id === departamentoId)} vacio="Sin trámites configurados" columnas={[
        { clave: 'nombre', titulo: 'Trámite', render: (t) => <div><div className="font-medium">{t.nombre}</div>{t.descripcion && <div className="text-xs text-slate-500">{t.descripcion}</div>}</div> },
        { clave: 'plazo', titulo: 'Plazo', render: (t) => t.plazo_dias ? `${t.plazo_dias} días ${t.plazo_habiles ? 'hábiles' : 'naturales'}` : '—' },
        { clave: 'docs', titulo: 'Documentación', oculta: 'md', render: (t) => <span className="text-xs">{(t.documentos_requeridos ?? []).join(' · ') || '—'}</span> },
        { clave: 'honorarios', titulo: 'Honorarios', oculta: 'sm', className: 'text-right', render: (t) => t.honorarios_defecto ? fEur(t.honorarios_defecto) : '—' },
        { clave: 'base', titulo: 'Base legal', oculta: 'lg', render: (t) => <span className="text-xs text-slate-600">{t.base_legal ?? '—'}</span> },
      ]} />
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Los administradores pueden modificar el catálogo, los plazos y las plantillas de tareas en Administración › Tipos de trámite.</p>
    </Tarjeta>
  );
}
