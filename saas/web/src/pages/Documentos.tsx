import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Folder, FolderOpen, Search, Send, Upload } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDepartamentos } from '../lib/datos';
import { TIPOS_DOCUMENTO, fFecha, fFechaHora } from '../lib/formato';
import { Boton, Cabecera, Cargando, Dep, Input, Insignia, Pestanas, Select, Tabla, Tarjeta, Vacio, cx, useAviso } from '../components/ui';
import { ModalSubida, PanelDocumentos } from '../components/documentos';

function Pendientes() {
  const nav = useNavigate();
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data: deps = [] } = useDepartamentos();
  const [dep, setDep] = useState('');
  const [subir, setSubir] = useState<any>(null);
  const { data = [], isLoading } = useQuery({ queryKey: ['docs-pendientes', dep], queryFn: () => api.get<any[]>(`/documentos/pendientes${qs({ departamento_id: dep })}`) });
  const solicitar = async (r: any) => {
    try { await api.post(`/expedientes/${r.expediente_id}/solicitar-documentacion`); aviso.ok(`Solicitud registrada para ${r.numero}`); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <Tarjeta>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-3">
        <Select className="w-60" value={dep} onChange={(e) => setDep(e.target.value)} vacio="Todos los departamentos" opciones={deps.map((d) => [d.id, d.nombre])} />
        <span className="text-xs text-slate-500">{data.length} documento(s) pendientes de recibir en expedientes abiertos</span>
      </div>
      {isLoading ? <Cargando /> : <Tabla filas={data} vacio="No hay documentación pendiente" columnas={[
        { clave: 'nombre', titulo: 'Documento', render: (r) => <span className="font-medium">{r.nombre}</span> },
        { clave: 'exp', titulo: 'Expediente', render: (r) => <button className="text-left" onClick={() => nav(`/expedientes/${r.expediente_id}?pestana=requerida`)}><span className="flex items-center gap-1"><Dep codigo={r.departamento_codigo} color={r.departamento_color} /><span className="font-mono text-xs text-marca-700 hover:underline">{r.numero}</span></span><span className="text-xs text-slate-500">{r.asunto}</span></button> },
        { clave: 'cliente', titulo: 'Cliente', oculta: 'md' },
        { clave: 'responsable', titulo: 'Responsable', oculta: 'lg' },
        { clave: 'estado', titulo: 'Estado', render: (r) => r.estado === 'solicitado' ? <Insignia className="bg-sky-100 text-sky-800">Solicitado {fFecha(r.fecha_solicitud)}</Insignia> : <Insignia className="bg-amber-100 text-amber-800">Sin solicitar</Insignia> },
        { clave: 'dias', titulo: 'Espera', className: 'text-right', render: (r) => <span className={cx(r.dias_espera > 15 && 'font-semibold text-red-700')}>{r.dias_espera} d</span> },
        { clave: 'acc', titulo: '', render: (r) => puede('escribir') && <div className="flex justify-end gap-1">
          <Boton tam="sm" icono={<Upload className="size-3.5" />} onClick={() => setSubir(r)}>Aportar</Boton>
          {r.estado === 'pendiente' && <Boton tam="sm" variante="secundario" icono={<Send className="size-3.5" />} onClick={() => solicitar(r)}>Solicitar</Boton>}
        </div> },
      ]} />}
      <ModalSubida abierto={!!subir} onCerrar={() => setSubir(null)} contexto={subir ? { expediente_id: subir.expediente_id, cliente_id: subir.cliente_id } : {}} requerido={subir ? { id: subir.id, nombre: subir.nombre } : undefined} />
    </Tarjeta>
  );
}

function Carpetas() {
  const [cliente, setCliente] = useState<any>(null);
  const [carpeta, setCarpeta] = useState<any>(null);
  const [q, setQ] = useState('');
  const { data: clientes = [], isLoading } = useQuery({ queryKey: ['carpetas', q], queryFn: () => api.get<any[]>(`/documentos/carpetas${qs({ q })}`) });
  const { data: carpetas = [] } = useQuery({ queryKey: ['carpetas', 'cliente', cliente?.id], queryFn: () => api.get<any[]>(`/documentos/carpetas?cliente_id=${cliente.id}`), enabled: !!cliente });
  return (
    <div className="grid gap-4 lg:grid-cols-4">
      <Tarjeta className="lg:col-span-1">
        <div className="border-b border-slate-100 p-2"><Input placeholder="Buscar cliente…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {isLoading ? <Cargando /> : <ul className="scroll-fino max-h-[65vh] overflow-y-auto p-1">
          {clientes.map((c) => <li key={c.id}>
            <button onClick={() => { setCliente(c); setCarpeta(null); }} className={cx('flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50', cliente?.id === c.id && 'bg-marca-50 font-semibold text-marca-800')}>
              {cliente?.id === c.id ? <FolderOpen className="size-4 shrink-0 text-amber-500" /> : <Folder className="size-4 shrink-0 text-amber-500" />}<span className="truncate">{c.nombre}</span><span className="ml-auto text-xs text-slate-400">{c.documentos}</span></button>
          </li>)}
          {!clientes.length && <Vacio texto="Sin carpetas" />}
        </ul>}
      </Tarjeta>
      <div className="space-y-4 lg:col-span-3">
        {!cliente ? <Tarjeta><Vacio texto="Seleccione un cliente para ver sus carpetas. Cada cliente tiene una carpeta general y una subcarpeta por expediente, que se crean automáticamente al incorporar documentos." /></Tarjeta> : <>
          <Tarjeta titulo={<span className="flex items-center gap-1">{cliente.nombre}{carpeta && <><ChevronRight className="size-4" />{carpeta.carpeta}</>}</span>}>
            <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
              {carpetas.map((k) => (
                <button key={k.expediente_id ?? 0} onClick={() => setCarpeta(k)} className={cx('flex items-start gap-2 rounded-lg border p-2.5 text-left hover:border-marca-500', carpeta?.carpeta === k.carpeta ? 'border-marca-500 bg-marca-50' : 'border-slate-200')}>
                  <Folder className="mt-0.5 size-5 shrink-0 text-amber-500" />
                  <span className="min-w-0"><span className="flex items-center gap-1 text-sm font-medium">{k.departamento_codigo && <Dep codigo={k.departamento_codigo} color={k.departamento_color} />}<span className="truncate font-mono text-xs">{k.carpeta}</span></span>
                    {k.asunto && <span className="block truncate text-xs text-slate-500">{k.asunto}</span>}
                    <span className="block text-[11px] text-slate-400">{k.documentos} doc. · {fFechaHora(k.ultimo)}</span></span>
                </button>))}
            </div>
          </Tarjeta>
          {carpeta && <Tarjeta><PanelDocumentos filtros={carpeta.expediente_id ? { expediente_id: carpeta.expediente_id } : { cliente_id: cliente.id, sin_expediente: 'true' }}
            contexto={carpeta.expediente_id ? { expediente_id: carpeta.expediente_id, cliente_id: cliente.id } : { cliente_id: cliente.id }} /></Tarjeta>}
        </>}
      </div>
    </div>
  );
}

export default function Documentos() {
  const [sp, setSp] = useSearchParams();
  const pestana = sp.get('pestana') ?? 'todos';
  const { data: deps = [] } = useDepartamentos();
  const { data: etiquetas = [] } = useQuery({ queryKey: ['etiquetas'], queryFn: () => api.get<string[]>('/documentos/etiquetas') });
  const f = Object.fromEntries(['q', 'tipo_documento', 'departamento_id', 'etiqueta'].map((k) => [k, sp.get(k) ?? '']));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const filtros = (
    <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className="relative lg:col-span-2"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input className="pl-8" placeholder="Nombre, tipo, etiqueta, cliente o expediente…" value={f.q} onChange={(e) => set('q', e.target.value)} /></div>
      <Select value={f.tipo_documento} onChange={(e) => set('tipo_documento', e.target.value)} vacio="Todos los tipos" opciones={Object.entries(TIPOS_DOCUMENTO)} />
      <Select value={f.departamento_id} onChange={(e) => set('departamento_id', e.target.value)} vacio="Todos los departamentos" opciones={deps.map((d) => [d.id, d.nombre])} />
      <Select value={f.etiqueta} onChange={(e) => set('etiqueta', e.target.value)} vacio="Todas las etiquetas" opciones={etiquetas.map((t) => [t, t])} />
    </div>
  );
  return (
    <div>
      <Cabecera titulo="Gestión documental" subtitulo="Documentos organizados por cliente, departamento y expediente, con versiones, etiquetas y control de caducidad" />
      <Pestanas activa={pestana} onCambio={(p) => setSp({ pestana: p }, { replace: true })} pestanas={[
        { id: 'todos', titulo: 'Todos los documentos' }, { id: 'carpetas', titulo: 'Carpetas' }, { id: 'pendientes', titulo: 'Pendientes de recibir' },
        { id: 'caducados', titulo: 'Caducados o por caducar' }, { id: 'plantillas', titulo: 'Plantillas' },
      ]} />
      {pestana === 'todos' && <Tarjeta>{filtros}<PanelDocumentos filtros={f} contexto={{}} /></Tarjeta>}
      {pestana === 'carpetas' && <Carpetas />}
      {pestana === 'pendientes' && <Pendientes />}
      {pestana === 'caducados' && <Tarjeta><p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">Documentos caducados o que caducan en los próximos 30 días (DNI, certificados, poderes, autorizaciones…).</p><PanelDocumentos filtros={{ caducados: 'true' }} ocultarSubir /></Tarjeta>}
      {pestana === 'plantillas' && <Tarjeta><PanelDocumentos filtros={{ plantillas: 'true', q: f.q }} contexto={{ es_plantilla: true }} /></Tarjeta>}
    </div>
  );
}
