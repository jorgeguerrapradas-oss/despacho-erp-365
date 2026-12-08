import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Check, Copy, FileDown, FileQuestion, Lock, Pencil, Plus, Receipt, Send, Trash2, Upload, UserRound, Car, BriefcaseBusiness } from 'lucide-react';
import { api, descargar } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_EXPEDIENTE, PRIORIDADES, fEur, fFecha } from '../lib/formato';
import { Boton, Cabecera, Cargando, Dep, ErrorCaja, Insignia, Mapa, Modal, Pestanas, Select, Tabla, Tarjeta, Textarea, Vacio, useAviso, useConfirmar } from '../components/ui';
import { FechaLimite, ModalExpediente } from '../components/expedientes';
import { ModalSubida, PanelDocumentos } from '../components/documentos';
import { ListaTareas } from '../components/tareas';
import { PanelComunicaciones } from '../components/comunicaciones';
import { TablaFacturas } from '../components/facturas';
import { Timeline } from '../components/Timeline';
import { ListaVencimientos } from '../components/vencimientos';
import { ModalFormulario } from '../components/Formulario';

const ESTADOS_REQ: Record<string, { t: string; c: string }> = {
  pendiente: { t: 'Pendiente', c: 'bg-amber-100 text-amber-800' }, solicitado: { t: 'Solicitado al cliente', c: 'bg-sky-100 text-sky-800' },
  recibido: { t: 'Recibido', c: 'bg-indigo-100 text-indigo-800' }, revisado: { t: 'Revisado', c: 'bg-emerald-100 text-emerald-800' }, no_aplica: { t: 'No aplica', c: 'bg-slate-100 text-slate-500' },
};
const Dato = ({ etiqueta, children, className }: { etiqueta: string; children: React.ReactNode; className?: string }) => (
  <div className={className}><dt className="text-xs font-medium text-slate-500">{etiqueta}</dt><dd className="mt-0.5 text-sm text-slate-900">{children === null || children === undefined || children === '' ? <span className="text-slate-400">—</span> : children}</dd></div>
);

export default function ExpedienteFicha() {
  const { id } = useParams();
  const eid = Number(id);
  const [sp, setSp] = useSearchParams();
  const pestana = sp.get('pestana') ?? 'resumen';
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [editar, setEditar] = useState(false);
  const [subirReq, setSubirReq] = useState<any>(null);
  const [nuevoReq, setNuevoReq] = useState(false);
  const [actuacion, setActuacion] = useState({ tipo: 'actuacion', descripcion: '' });
  const [textoSolicitud, setTextoSolicitud] = useState<string | null>(null);
  const { data: e, isLoading, error } = useQuery({ queryKey: ['expediente', id], queryFn: () => api.get<any>(`/expedientes/${id}`) });
  const { data: historial = [] } = useQuery({ queryKey: ['expediente-historial', id], queryFn: () => api.get<any[]>(`/expedientes/${id}/historial`), enabled: !!e });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const archivado = e.estado === 'archivado';
  const editable = puede('escribir') && !archivado;
  const refrescar = () => void qc.invalidateQueries();
  const accion = async (fn: () => Promise<any>, ok: string) => { try { const r = await fn(); aviso.ok(ok); refrescar(); return r; } catch (er) { aviso.error(er); } };
  const cambiarEstado = (estado: string) => accion(() => api.put(`/expedientes/${eid}`, { estado }), `Estado: ${ESTADOS_EXPEDIENTE[estado].t}`);
  const duplicar = async () => {
    if (!(await confirmar({ titulo: 'Duplicar expediente', mensaje: 'Se creará un expediente nuevo con los mismos datos, tareas y documentación requerida del tipo de trámite (sin documentos ni historial).', boton: 'Duplicar' }))) return;
    const r = await accion(() => api.post(`/expedientes/${eid}/duplicar`), 'Expediente duplicado');
    if (r) nav(`/expedientes/${r.id}`);
  };
  const archivar = async () => {
    if (!(await confirmar({ titulo: 'Archivar expediente', mensaje: 'El expediente se cerrará y sus vencimientos se marcarán como completados. Toda la información se conserva y podrá desarchivarse.', boton: 'Archivar' }))) return;
    void accion(() => api.post(`/expedientes/${eid}/archivar`), 'Expediente archivado');
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar expediente', mensaje: 'Solo se pueden eliminar expedientes sin documentos, facturas ni presentaciones. Normalmente debe archivarse. ¿Eliminar?', peligro: true, boton: 'Eliminar' }))) return;
    const r = await accion(() => api.del(`/expedientes/${eid}`), 'Expediente eliminado');
    if (r) nav('/expedientes');
  };
  const solicitar = async () => {
    const r = await accion(() => api.post(`/expedientes/${eid}/solicitar-documentacion`), 'Solicitud registrada en comunicaciones');
    if (r?.texto) setTextoSolicitud(r.texto);
  };
  const estadoReq = (r: any, estado: string) => accion(() => api.put(`/expedientes/${eid}/documentos-requeridos/${r.id}`, { estado }), 'Documentación actualizada');
  const borrarReq = async (r: any) => { if (await confirmar({ titulo: 'Quitar documento requerido', mensaje: `¿Quitar «${r.nombre}» de la lista?`, peligro: true })) void accion(() => api.del(`/expedientes/${eid}/documentos-requeridos/${r.id}`), 'Eliminado de la lista'); };
  const registrarActuacion = async () => {
    if (!actuacion.descripcion.trim()) return;
    await accion(() => api.post(`/expedientes/${eid}/actuaciones`, actuacion), 'Actuación registrada');
    setActuacion({ tipo: 'actuacion', descripcion: '' });
  };
  const reqs: any[] = e.documentos_requeridos;
  const pendientes = reqs.filter((r) => ['pendiente', 'solicitado'].includes(r.estado)).length;
  const pestanas = [
    { id: 'resumen', titulo: 'Resumen' },
    { id: 'requerida', titulo: 'Documentación requerida', n: pendientes },
    { id: 'documentos', titulo: 'Documentos' },
    { id: 'tareas', titulo: 'Tareas', n: e.tareas_pendientes },
    { id: 'vencimientos', titulo: 'Plazos y recordatorios' },
    { id: 'comunicaciones', titulo: 'Comunicaciones' },
    { id: 'historial', titulo: 'Línea temporal', n: historial.length },
    ...(puede('ver_facturacion') ? [{ id: 'facturas', titulo: 'Facturación' }] : []),
  ];
  const inicialEdicion = { ...e, colaboradores: e.colaboradores.map((c: any) => c.id) };

  return (
    <div>
      <Cabecera color={e.departamento_color}
        titulo={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-lg text-slate-500">{e.numero}</span>{e.asunto}</span>}
        subtitulo={<span className="flex flex-wrap items-center gap-2"><Dep codigo={e.departamento_codigo} color={e.departamento_color} />{e.departamento} · <Link className="text-marca-700 hover:underline" to={`/clientes/${e.cliente_id}`}>{e.cliente}</Link>{e.tipo_tramite && <> · {e.tipo_tramite}</>}{e.restringido && <Insignia className="bg-red-50 text-red-700"><Lock className="size-3" />Acceso restringido</Insignia>}</span>}
        acciones={<>
          {editable && <Boton icono={<Pencil className="size-4" />} onClick={() => setEditar(true)}>Editar</Boton>}
          <Boton variante="secundario" icono={<FileDown className="size-4" />} onClick={() => descargar(`/expedientes/${eid}/pdf`).catch(aviso.error)}>PDF</Boton>
          {puede('escribir') && <Boton variante="secundario" icono={<Copy className="size-4" />} onClick={duplicar}>Duplicar</Boton>}
          {puede('facturar') && !archivado && <Boton variante="secundario" icono={<Receipt className="size-4" />} onClick={() => nav(`/facturacion/facturas/nueva?cliente_id=${e.cliente_id}&expediente_id=${eid}`)}>Facturar</Boton>}
          {puede('escribir') && (archivado
            ? <Boton variante="secundario" icono={<ArchiveRestore className="size-4" />} onClick={() => accion(() => api.post(`/expedientes/${eid}/desarchivar`), 'Expediente desarchivado')}>Desarchivar</Boton>
            : <Boton variante="secundario" icono={<Archive className="size-4" />} onClick={archivar}>Archivar</Boton>)}
          {puede('eliminar') && <Boton variante="fantasma" title="Eliminar" onClick={eliminar}><Trash2 className="size-4 text-red-600" /></Boton>}
        </>} />

      <div className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <div><span className="block text-xs font-medium text-slate-500">Estado</span>
          {editable ? <Select className="mt-1" value={e.estado} onChange={(ev) => cambiarEstado(ev.target.value)} opciones={Object.entries(ESTADOS_EXPEDIENTE).filter(([k]) => k !== 'archivado').map(([k, v]) => [k, v.t])} />
            : <div className="mt-1"><Mapa mapa={ESTADOS_EXPEDIENTE} valor={e.estado} /></div>}</div>
        <div><span className="block text-xs font-medium text-slate-500">Prioridad</span><div className="mt-2"><Mapa mapa={PRIORIDADES} valor={e.prioridad} /></div></div>
        <div><span className="block text-xs font-medium text-slate-500">Responsable</span><div className="mt-2 flex items-center gap-1 text-sm"><UserRound className="size-4 text-slate-400" />{e.responsable ?? 'Sin asignar'}</div>
          {e.colaboradores.length > 0 && <div className="text-xs text-slate-500">Colaboran: {e.colaboradores.map((c: any) => c.nombre).join(', ')}</div>}</div>
        <div><span className="block text-xs font-medium text-slate-500">Fecha límite</span><div className="mt-2 text-sm"><FechaLimite fecha={e.fecha_limite} estado={e.estado} /></div>
          <div className="text-xs text-slate-500">Apertura: {fFecha(e.fecha_apertura)}{e.fecha_finalizacion && ` · Fin: ${fFecha(e.fecha_finalizacion)}`}</div></div>
        <div><span className="block text-xs font-medium text-slate-500">Documentación</span>
          <div className="mt-2 text-sm">{reqs.length === 0 ? <span className="text-slate-400">Sin requisitos</span> : pendientes ? <button className="font-semibold text-amber-700 hover:underline" onClick={() => setSp({ pestana: 'requerida' })}>{pendientes} pendiente{pendientes > 1 ? 's' : ''} de {reqs.length}</button> : <span className="flex items-center gap-1 font-semibold text-emerald-700"><Check className="size-4" />Completa</span>}</div></div>
      </div>

      <Pestanas pestanas={pestanas} activa={pestana} onCambio={(p) => setSp({ pestana: p }, { replace: true })} />

      {pestana === 'resumen' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Tarjeta titulo="Descripción"><p className="whitespace-pre-wrap p-4 text-sm text-slate-700">{e.descripcion || <span className="text-slate-400">Sin descripción</span>}</p></Tarjeta>
            <Tarjeta titulo="Procedimiento ante la Administración">
              <dl className="grid gap-4 p-4 sm:grid-cols-3">
                <Dato etiqueta="Administración competente">{e.administracion}</Dato>
                <Dato etiqueta="Organismo destinatario">{e.organismo}</Dato>
                <Dato etiqueta="Nº de registro / CSV"><span className="font-mono text-xs">{e.numero_registro}</span></Dato>
                <Dato etiqueta="Fecha de presentación">{fFecha(e.fecha_presentacion)}</Dato>
                <Dato etiqueta="Plazo de resolución">{e.plazo_resolucion_dias ? `${e.plazo_resolucion_dias} días` : null}</Dato>
                <Dato etiqueta="Fecha de notificación">{fFecha(e.fecha_notificacion)}</Dato>
                {e.departamento_codigo === 'FIS' && <><Dato etiqueta="Modelo tributario">{e.modelo_tributario}</Dato><Dato etiqueta="Ejercicio / periodo">{e.ejercicio ? `${e.ejercicio} · ${e.periodo ?? ''}` : null}</Dato></>}
                {e.vehiculo_id && <Dato etiqueta="Vehículo"><Link className="flex items-center gap-1 font-mono text-marca-700 hover:underline" to={`/trafico/vehiculos/${e.vehiculo_id}`}><Car className="size-4" />{e.vehiculo_matricula}</Link></Dato>}
                {e.trabajador_id && <Dato etiqueta="Trabajador"><span className="flex items-center gap-1"><BriefcaseBusiness className="size-4 text-slate-400" />{e.trabajador}</span></Dato>}
              </dl>
            </Tarjeta>
            <Tarjeta titulo="Próximas acciones"><p className="whitespace-pre-wrap p-4 text-sm text-slate-700">{e.proximas_acciones || <span className="text-slate-400">No se han indicado</span>}</p></Tarjeta>
          </div>
          <div className="space-y-4">
            <Tarjeta titulo="Cliente">
              <div className="space-y-1 p-4 text-sm">
                <Link to={`/clientes/${e.cliente_id}`} className="font-semibold text-marca-700 hover:underline">{e.cliente_datos.nombre}</Link>
                <div className="text-xs text-slate-500">{e.cliente_datos.codigo} · {e.cliente_datos.nif}</div>
                {e.cliente_datos.telefono && <div><a href={`tel:${e.cliente_datos.telefono}`} className="hover:underline">{e.cliente_datos.telefono}</a></div>}
                {e.cliente_datos.email && <div><a href={`mailto:${e.cliente_datos.email}`} className="hover:underline">{e.cliente_datos.email}</a></div>}
                {e.cliente_datos.persona_contacto && <div className="text-xs text-slate-500">Contacto: {e.cliente_datos.persona_contacto}</div>}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Económico">
              <dl className="grid grid-cols-2 gap-3 p-4"><Dato etiqueta="Coste / suplidos">{fEur(e.coste)}</Dato><Dato etiqueta="Honorarios">{fEur(e.honorarios)}</Dato></dl>
            </Tarjeta>
            <Tarjeta titulo="Notas internas"><p className="whitespace-pre-wrap p-4 text-sm text-slate-700">{e.notas_internas || <span className="text-slate-400">Sin notas</span>}</p></Tarjeta>
          </div>
        </div>
      )}

      {pestana === 'requerida' && (
        <Tarjeta titulo="Control de documentación necesaria para el trámite"
          acciones={editable && <>
            {reqs.some((r) => r.estado === 'pendiente') && <Boton tam="sm" variante="secundario" icono={<Send className="size-3.5" />} onClick={solicitar}>Solicitar al cliente</Boton>}
            <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => setNuevoReq(true)}>Añadir</Boton>
          </>}>
          {reqs.length === 0 ? <Vacio texto="No hay documentación requerida. Añádala o elija un tipo de trámite con plantilla de documentos." /> : (
            <Tabla filas={reqs} columnas={[
              { clave: 'nombre', titulo: 'Documento', render: (r) => <div><span className="font-medium">{r.nombre}</span>{r.documento_nombre && <div className="text-xs text-emerald-700">Aportado: {r.documento_nombre}</div>}{r.observaciones && <div className="text-xs text-slate-500">{r.observaciones}</div>}</div> },
              { clave: 'estado', titulo: 'Estado', render: (r) => <Insignia className={ESTADOS_REQ[r.estado]?.c}>{ESTADOS_REQ[r.estado]?.t}</Insignia> },
              { clave: 'fechas', titulo: 'Fechas', oculta: 'sm', render: (r) => <span className="text-xs text-slate-500">{r.fecha_solicitud && <>Solicitado {fFecha(r.fecha_solicitud)}<br /></>}{r.fecha_recepcion && <>Recibido {fFecha(r.fecha_recepcion)}</>}</span> },
              { clave: 'acc', titulo: '', render: (r) => editable && (
                <div className="flex flex-wrap justify-end gap-1">
                  {['pendiente', 'solicitado'].includes(r.estado) && <Boton tam="sm" icono={<Upload className="size-3.5" />} onClick={() => setSubirReq(r)}>Aportar</Boton>}
                  {['pendiente', 'solicitado'].includes(r.estado) && <Boton tam="sm" variante="secundario" onClick={() => estadoReq(r, 'recibido')}>Recibido</Boton>}
                  {r.estado === 'recibido' && <Boton tam="sm" variante="exito" icono={<Check className="size-3.5" />} onClick={() => estadoReq(r, 'revisado')}>Revisado</Boton>}
                  {r.estado !== 'no_aplica' && r.estado !== 'revisado' && <Boton tam="sm" variante="fantasma" onClick={() => estadoReq(r, 'no_aplica')}>No aplica</Boton>}
                  {['revisado', 'no_aplica'].includes(r.estado) && <Boton tam="sm" variante="fantasma" onClick={() => estadoReq(r, 'pendiente')}>Reabrir</Boton>}
                  <Boton tam="sm" variante="fantasma" title="Quitar" onClick={() => borrarReq(r)}><Trash2 className="size-3.5 text-red-600" /></Boton>
                </div>) },
            ]} />
          )}
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500"><FileQuestion className="mr-1 inline size-3.5" />Cuando toda la documentación está recibida o revisada, el expediente pasa automáticamente de «pendiente de documentación» a «en preparación».</p>
        </Tarjeta>
      )}
      {pestana === 'documentos' && <Tarjeta><PanelDocumentos filtros={{ expediente_id: eid }} contexto={{ expediente_id: eid, cliente_id: e.cliente_id }} ocultarSubir={!editable} /></Tarjeta>}
      {pestana === 'tareas' && <Tarjeta><ListaTareas filtros={{ expediente_id: eid }} nuevaInicial={{ expediente_id: eid, cliente_id: e.cliente_id }} /></Tarjeta>}
      {pestana === 'vencimientos' && <Tarjeta><ListaVencimientos filtros={{ expediente_id: eid }} inicial={{ expediente_id: eid, cliente_id: e.cliente_id, departamento_id: e.departamento_id, tipo: 'expediente' }} /></Tarjeta>}
      {pestana === 'comunicaciones' && <Tarjeta><PanelComunicaciones filtros={{ expediente_id: eid }} contexto={{ expediente_id: eid, cliente_id: e.cliente_id }} /></Tarjeta>}
      {pestana === 'historial' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Tarjeta className="p-4 lg:col-span-2"><Timeline eventos={historial} /></Tarjeta>
          {editable && <Tarjeta titulo="Registrar actuación">
            <div className="space-y-2 p-4">
              <Select value={actuacion.tipo} onChange={(ev) => setActuacion({ ...actuacion, tipo: ev.target.value })} opciones={[['actuacion', 'Actuación'], ['nota', 'Nota'], ['llamada', 'Llamada'], ['presentacion', 'Presentación'], ['resolucion', 'Resolución']]} />
              <Textarea rows={4} value={actuacion.descripcion} onChange={(ev) => setActuacion({ ...actuacion, descripcion: ev.target.value })} placeholder="Describa la actuación realizada…" />
              <Boton className="w-full" disabled={!actuacion.descripcion.trim()} onClick={registrarActuacion}>Añadir a la línea temporal</Boton>
              <p className="text-xs text-slate-500">Los cambios de datos, estados, documentos, tareas, comunicaciones y facturas se registran automáticamente.</p>
            </div>
          </Tarjeta>}
        </div>
      )}
      {pestana === 'facturas' && <Tarjeta><TablaFacturas filtros={{ expediente_id: eid }} ocultarCliente /></Tarjeta>}

      <ModalExpediente abierto={editar} onCerrar={() => setEditar(false)} id={eid} inicial={inicialEdicion} />
      <ModalSubida abierto={!!subirReq} onCerrar={() => setSubirReq(null)} contexto={{ expediente_id: eid, cliente_id: e.cliente_id }} requerido={subirReq ?? undefined} />
      <ModalFormulario abierto={nuevoReq} onCerrar={() => setNuevoReq(false)} titulo="Añadir documentación requerida" inicial={{ estado: 'pendiente' }}
        campos={[{ nombre: 'nombre', etiqueta: 'Documento', requerido: true, ancho: 3 }, { nombre: 'observaciones', etiqueta: 'Observaciones', ancho: 3 }]}
        onGuardar={async (v) => { await api.post(`/expedientes/${eid}/documentos-requeridos`, v); aviso.ok('Añadido'); refrescar(); }} />
      <Modal abierto={textoSolicitud !== null} onCerrar={() => setTextoSolicitud(null)} titulo="Solicitud de documentación registrada"
        pie={<><Boton variante="secundario" onClick={() => { void navigator.clipboard?.writeText(textoSolicitud ?? ''); aviso.ok('Texto copiado'); }}>Copiar texto</Boton>
          {e.cliente_datos.email && <a className="inline-flex items-center rounded-lg bg-marca-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-marca-800" href={`mailto:${e.cliente_datos.email}?subject=${encodeURIComponent(`Documentación necesaria · ${e.numero}`)}&body=${encodeURIComponent(textoSolicitud ?? '')}`}>Abrir en el correo</a>}</>}>
        <p className="mb-2 text-sm text-slate-600">Se ha registrado en el historial de comunicaciones y los documentos han pasado a «solicitado». Puede enviar este texto al cliente:</p>
        <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{textoSolicitud}</pre>
      </Modal>
    </div>
  );
}
