import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileWarning } from 'lucide-react';
import { api, qs } from '../lib/api';
import { ESTADOS_EXPEDIENTE, PRIORIDADES, diasHasta, fEur, fFecha } from '../lib/formato';
import { useDepartamentos } from '../lib/datos';
import { Cargando, Dep, ErrorCaja, Mapa, Paginador, Tabla, cx, useAviso, type Columna } from './ui';
import { ModalFormulario, type DefCampo } from './Formulario';

export function FechaLimite({ fecha, estado }: { fecha?: string | null; estado?: string }) {
  if (!fecha) return <span className="text-slate-400">—</span>;
  const d = diasHasta(fecha)!;
  const cerrado = ['finalizado', 'archivado', 'resuelto'].includes(estado ?? '');
  return (
    <span className={cx('whitespace-nowrap', !cerrado && d < 0 && 'font-semibold text-red-700', !cerrado && d >= 0 && d <= 7 && 'font-semibold text-orange-600')}>
      {!cerrado && d < 0 && <AlertTriangle className="mr-1 inline size-3.5" />}{fFecha(fecha)}
      {!cerrado && d >= 0 && d <= 7 && <span className="ml-1 text-xs">({d === 0 ? 'hoy' : `${d} d`})</span>}
    </span>
  );
}

export function TablaExpedientes({ filtros, ocultar = [], porPagina = 25, columnasExtra = [] }: { filtros: Record<string, any>; ocultar?: string[]; porPagina?: number; columnasExtra?: Columna<any>[] }) {
  const nav = useNavigate();
  const [pagina, setPagina] = useState(1);
  const [orden, setOrden] = useState<{ campo: string; dir: 'asc' | 'desc' }>({ campo: '', dir: 'desc' });
  const clave = JSON.stringify(filtros);
  const [ultimaClave, setUltima] = useState(clave);
  if (clave !== ultimaClave) { setUltima(clave); setPagina(1); }
  const { data, isLoading, error } = useQuery({
    queryKey: ['expedientes', filtros, pagina, orden],
    queryFn: () => api.get<any>(`/expedientes${qs({ ...filtros, pagina, por_pagina: porPagina, orden: orden.campo, dir: orden.dir })}`),
  });
  if (isLoading) return <Cargando />;
  if (error) return <div className="p-4"><ErrorCaja error={error} /></div>;
  const cols: Columna<any>[] = [
    { clave: 'numero', titulo: 'Expediente', ordenable: true, render: (e) => (
      <div><div className="flex items-center gap-1.5"><Dep codigo={e.departamento_codigo} color={e.departamento_color} /><span className="font-mono text-xs font-semibold">{e.numero}</span></div>
        {e.restringido && <span className="text-[10px] text-red-600">Acceso restringido</span>}</div>) },
    { clave: 'asunto', titulo: 'Asunto', ordenable: true, render: (e) => (
      <div className="max-w-sm"><div className="font-medium text-slate-900">{e.asunto}</div><div className="text-xs text-slate-500">{e.tipo_tramite ?? ''}{e.vehiculo_matricula ? ` · ${e.vehiculo_matricula}` : ''}{e.trabajador ? ` · ${e.trabajador}` : ''}</div></div>) },
    { clave: 'cliente', titulo: 'Cliente', ordenable: true, oculta: 'md', render: (e) => <span className="text-sm">{e.cliente}</span> },
    { clave: 'responsable', titulo: 'Responsable', ordenable: true, oculta: 'lg', render: (e) => <span className="text-xs">{e.responsable ?? '—'}</span> },
    { clave: 'prioridad', titulo: 'Prioridad', ordenable: true, oculta: 'sm', render: (e) => <Mapa mapa={PRIORIDADES} valor={e.prioridad} /> },
    { clave: 'estado', titulo: 'Estado', ordenable: true, render: (e) => (
      <div className="space-y-1"><Mapa mapa={ESTADOS_EXPEDIENTE} valor={e.estado} />
        {e.docs_pendientes > 0 && <div className="flex items-center gap-1 text-[11px] text-amber-700"><FileWarning className="size-3" />{e.docs_pendientes} doc. pendiente{e.docs_pendientes > 1 ? 's' : ''}</div>}</div>) },
    ...columnasExtra,
    { clave: 'fecha_apertura', titulo: 'Apertura', ordenable: true, oculta: 'lg', render: (e) => fFecha(e.fecha_apertura) },
    { clave: 'fecha_limite', titulo: 'Fecha límite', ordenable: true, render: (e) => <FechaLimite fecha={e.fecha_limite} estado={e.estado} /> },
    { clave: 'honorarios', titulo: 'Honorarios', oculta: 'lg', className: 'text-right', render: (e) => fEur(e.honorarios) },
  ];
  return (
    <>
      <Tabla columnas={cols.filter((c) => !ocultar.includes(c.clave))} filas={data.datos} onFila={(e) => nav(`/expedientes/${e.id}`)} vacio="No hay expedientes con estos filtros"
        orden={orden} onOrden={(c) => setOrden((o) => ({ campo: c, dir: o.campo === c && o.dir === 'asc' ? 'desc' : 'asc' }))} />
      <Paginador pagina={pagina} total={data.total} porPagina={porPagina} onPagina={setPagina} />
    </>
  );
}

const ADMINISTRACIONES: [string, string][] = [['Estatal', 'Estatal'], ['Autonómica', 'Autonómica'], ['Local', 'Local'], ['Seguridad Social / SEPE', 'Seguridad Social / SEPE'], ['Unión Europea', 'Unión Europea']];

export function camposExpediente(depCodigo: (id: number) => string | undefined, edicion = false): DefCampo[] {
  const es = (cod: string) => (v: Record<string, any>) => depCodigo(v.departamento_id) === cod;
  return [
    { nombre: 's1', etiqueta: 'Datos principales', tipo: 'seccion' },
    { nombre: 'cliente_id', etiqueta: 'Cliente', tipo: 'cliente', requerido: true, ancho: 3, disabled: edicion },
    { nombre: 'tipo_tramite_id', etiqueta: 'Tipo de trámite', tipo: 'tipo_tramite', ancho: 3,
      ayuda: 'Al elegir el trámite se asignan automáticamente el departamento, el plazo, las tareas y la documentación necesaria.',
      onCambio: (_v, vals, set, t) => { if (t) { set('departamento_id', t.departamento_id); if (!vals.asunto) set('asunto', t.nombre); if (!vals.honorarios && t.honorarios_defecto) set('honorarios', t.honorarios_defecto); } } },
    { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento', requerido: true },
    { nombre: 'responsable_id', etiqueta: 'Responsable', tipo: 'usuario', vacio: 'Yo mismo' },
    { nombre: 'asunto', etiqueta: 'Asunto', requerido: true, ancho: 3 },
    { nombre: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', ancho: 3 },
    { nombre: 'prioridad', etiqueta: 'Prioridad', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(PRIORIDADES).map(([k, v]) => [k, v.t]) },
    ...(edicion ? [{ nombre: 'estado', etiqueta: 'Estado', tipo: 'select' as const, requerido: true, ancho: 1 as const, opciones: Object.entries(ESTADOS_EXPEDIENTE).filter(([k]) => k !== 'archivado').map(([k, v]) => [k, v.t] as [string, string]) }] : []),
    { nombre: 'fecha_apertura', etiqueta: 'Fecha de apertura', tipo: 'date', ancho: 1, disabled: edicion },
    { nombre: 'fecha_limite', etiqueta: 'Fecha límite', tipo: 'date', ancho: 1, ayuda: edicion ? undefined : 'Vacía = se calcula según el plazo del trámite' },
    ...(edicion ? [{ nombre: 'fecha_finalizacion', etiqueta: 'Fecha de finalización', tipo: 'date' as const, ancho: 1 as const }] : []),
    { nombre: 'colaboradores', etiqueta: 'Empleados colaboradores', tipo: 'usuarios', ancho: 3 },
    { nombre: 's2', etiqueta: 'Procedimiento y presentación', tipo: 'seccion', visible: (v) => !!v.departamento_id },
    { nombre: 'administracion', etiqueta: 'Administración competente', tipo: 'select', opciones: ADMINISTRACIONES, visible: (v) => !!v.departamento_id },
    { nombre: 'organismo', etiqueta: 'Organismo destinatario', visible: (v) => !!v.departamento_id },
    { nombre: 'numero_registro', etiqueta: 'Nº de registro / CSV', ancho: 1, visible: (v) => !!v.departamento_id },
    { nombre: 'fecha_presentacion', etiqueta: 'Fecha de presentación', tipo: 'date', ancho: 1, visible: (v) => !!v.departamento_id },
    { nombre: 'plazo_resolucion_dias', etiqueta: 'Plazo de resolución (días)', tipo: 'number', ancho: 1, visible: (v) => !!v.departamento_id },
    { nombre: 'fecha_notificacion', etiqueta: 'Fecha de notificación', tipo: 'date', ancho: 1, visible: (v) => !!v.departamento_id },
    { nombre: 'modelo_tributario', etiqueta: 'Modelo tributario', ancho: 1, placeholder: '303', visible: es('FIS') },
    { nombre: 'ejercicio', etiqueta: 'Ejercicio', tipo: 'number', ancho: 1, visible: es('FIS') },
    { nombre: 'periodo', etiqueta: 'Periodo', tipo: 'select', ancho: 1, opciones: ['1T', '2T', '3T', '4T', '0A', '1P', '2P', '3P', ...Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))].map((p) => [p, p]), visible: es('FIS') },
    { nombre: 'vehiculo_id', etiqueta: 'Vehículo', tipo: 'vehiculo', ancho: 3, visible: es('TRA') },
    { nombre: 'trabajador_id', etiqueta: 'Trabajador', tipo: 'trabajador', ancho: 3, visible: es('LAB') },
    { nombre: 's3', etiqueta: 'Económico y seguimiento', tipo: 'seccion' },
    { nombre: 'coste', etiqueta: 'Coste / suplidos (€)', tipo: 'number', paso: '0.01', ancho: 1 },
    { nombre: 'honorarios', etiqueta: 'Honorarios (€)', tipo: 'number', paso: '0.01', ancho: 1 },
    { nombre: 'restringido', etiqueta: 'Acceso restringido (solo responsable y colaboradores)', tipo: 'checkbox', ancho: 1 },
    { nombre: 'proximas_acciones', etiqueta: 'Próximas acciones', tipo: 'textarea', ancho: 3 },
    { nombre: 'notas_internas', etiqueta: 'Notas internas', tipo: 'textarea', ancho: 3 },
  ];
}

export function ModalExpediente({ abierto, onCerrar, inicial, id }: { abierto: boolean; onCerrar: () => void; inicial?: Record<string, any>; id?: number }) {
  const { data: deps = [] } = useDepartamentos();
  const qc = useQueryClient();
  const nav = useNavigate();
  const aviso = useAviso();
  const depCodigo = (i: number) => deps.find((d) => d.id === Number(i))?.codigo;
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo={id ? 'Editar expediente' : 'Nuevo expediente'} ancho="max-w-3xl"
      campos={camposExpediente(depCodigo, !!id)} inicial={{ prioridad: 'media', ...inicial }} textoGuardar={id ? 'Guardar cambios' : 'Crear expediente'}
      onGuardar={async (v) => {
        if (id) {
          const { cliente_id, fecha_apertura, ...resto } = v;
          await api.put(`/expedientes/${id}`, resto);
          aviso.ok('Expediente actualizado');
        } else {
          const r = await api.post('/expedientes', v);
          aviso.ok(`Expediente ${r.numero} creado`);
          nav(`/expedientes/${r.id}`);
        }
        void qc.invalidateQueries();
      }} />
  );
}
