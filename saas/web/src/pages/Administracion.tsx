import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Play, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDepartamentos, useTiposTramite, useUsuariosBasico } from '../lib/datos';
import { fBytes, fEur, fFecha, fFechaHora } from '../lib/formato';
import { Boton, Cabecera, Campo, Cargando, Dep, ErrorCaja, Input, Insignia, Kpi, Paginador, Pestanas, Select, Tabla, Tarjeta, Textarea, Vacio, useAviso, useConfirmar } from '../components/ui';
import { ModalFormulario } from '../components/Formulario';
import { PROVINCIAS } from '../components/clientes';

function useConfig() { return useQuery({ queryKey: ['configuracion'], queryFn: () => api.get<any>('/maestros/configuracion') }); }

function Sistema() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const [ejecutando, setEjecutando] = useState(false);
  const { data: e, isLoading } = useQuery({ queryKey: ['estado'], queryFn: () => api.get<any>('/admin/estado') });
  const { data: ejec = [] } = useQuery({ queryKey: ['ejecuciones'], queryFn: () => api.get<any[]>('/admin/automatizaciones/ejecuciones') });
  const ejecutar = async () => {
    setEjecutando(true);
    try { const r = await api.post('/admin/automatizaciones/ejecutar'); aviso.ok(`Automatizaciones ejecutadas: ${Object.entries(r).filter(([, v]) => typeof v === 'number' && v > 0).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ') || 'sin cambios'}`); void qc.invalidateQueries(); }
    catch (er) { aviso.error(er); } finally { setEjecutando(false); }
  };
  if (isLoading) return <Cargando />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Base de datos" valor={fBytes(Number(e.base_datos_bytes))} icono={<Database className="size-5" />} />
        <Kpi titulo="Documentos almacenados" valor={fBytes(e.documentos_bytes)} detalle={`${e.documentos} archivos`} />
        <Kpi titulo="Clientes / expedientes" valor={`${e.clientes} / ${e.expedientes}`} />
        <Kpi titulo="Registros de auditoría" valor={e.registros_auditoria} />
      </div>
      <Tarjeta titulo="Automatizaciones" acciones={<Boton tam="sm" icono={<Play className="size-3.5" />} cargando={ejecutando} onClick={ejecutar}>Ejecutar ahora</Boton>}>
        <p className="px-4 pt-3 text-sm text-slate-600">Se ejecutan cada día según la programación <code className="rounded bg-slate-100 px-1">{e.cron_activo}</code> (hora de Madrid): vencimientos de contratos e ITV, expedientes recurrentes del calendario fiscal, avisos a 30/15/7/3/1 días, tareas vencidas, documentación pendiente, facturas impagadas, documentos caducados e informe semanal (lunes).</p>
        <Tabla filas={ejec} vacio="Sin ejecuciones" columnas={[
          { clave: 'inicio', titulo: 'Inicio', render: (x) => fFechaHora(x.inicio) },
          { clave: 'tipo', titulo: 'Tipo' },
          { clave: 'ok', titulo: 'Resultado', render: (x) => x.error ? <Insignia className="bg-red-100 text-red-700">Error</Insignia> : <Insignia className="bg-emerald-100 text-emerald-800">Correcto</Insignia> },
          { clave: 'res', titulo: 'Detalle', render: (x) => <span className="text-xs text-slate-600">{x.error ?? Object.entries(x.resultado ?? {}).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ')}</span> },
        ]} />
      </Tarjeta>
      <Tarjeta titulo="Copias de seguridad">
        <div className="space-y-2 p-4 text-sm text-slate-700">
          <p>El script <code className="rounded bg-slate-100 px-1">saas/scripts/copia-seguridad.sh</code> genera un volcado de PostgreSQL (<code>pg_dump</code>) y un archivo comprimido de los documentos, con fecha, y elimina las copias más antiguas que el periodo de retención. Prográmelo diariamente (cron o tarea programada) y guarde una copia cifrada fuera de las instalaciones.</p>
          <p className="text-xs text-slate-500">La capacidad de restaurar la disponibilidad y el acceso a los datos y la verificación periódica de las medidas forman parte de la seguridad del tratamiento (art. 32.1.c y d RGPD). Compruebe la restauración al menos una vez por trimestre.</p>
        </div>
      </Tarjeta>
    </div>
  );
}

function Despacho() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data, isLoading } = useConfig();
  const [d, setD] = useState<any>({});
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { if (data) setD(data.despacho ?? {}); }, [data]);
  if (isLoading) return <Cargando />;
  const guardar = async () => { setError(null); try { await api.put('/maestros/configuracion/despacho', d); aviso.ok('Datos del despacho guardados'); void qc.invalidateQueries({ queryKey: ['configuracion'] }); } catch (e) { setError(e); } };
  const c = (k: string, et: string, extra: any = {}) => <Campo etiqueta={et} className={extra.className}><Input type={extra.type} value={d[k] ?? ''} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></Campo>;
  return (
    <Tarjeta titulo="Datos del despacho (emisor de las facturas, art. 6.1 RD 1619/2012)">
      <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {c('nombre', 'Razón social', { className: 'lg:col-span-2' })}{c('nif', 'NIF')}{c('telefono', 'Teléfono')}
        {c('direccion', 'Dirección', { className: 'lg:col-span-2' })}{c('codigo_postal', 'Código postal')}{c('localidad', 'Localidad')}
        <Campo etiqueta="Provincia"><Select value={d.provincia ?? ''} onChange={(e) => setD({ ...d, provincia: e.target.value })} vacio="—" opciones={PROVINCIAS.map((p) => [p, p])} /></Campo>
        {c('email', 'Correo electrónico')}{c('iban', 'IBAN para cobros', { className: 'lg:col-span-2' })}
        {c('serie_facturas', 'Serie de facturas')}{c('dias_vencimiento_factura', 'Días de vencimiento', { type: 'number' })}{c('retencion_defecto', 'Retención por defecto (%)', { type: 'number' })}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-3"><ErrorCaja error={error} /><Boton onClick={guardar}>Guardar</Boton></div>
    </Tarjeta>
  );
}

function Departamentos() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data = [] } = useDepartamentos();
  const guardar = async (id: number, cambios: any) => { try { await api.put(`/maestros/departamentos/${id}`, cambios); aviso.ok('Departamento actualizado'); void qc.invalidateQueries({ queryKey: ['departamentos'] }); } catch (e) { aviso.error(e); } };
  return (
    <Tarjeta titulo="Departamentos y colores">
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {data.map((d) => (
          <div key={d.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
            <input type="color" defaultValue={d.color} className="size-10 cursor-pointer rounded border-0" onBlur={(e) => e.target.value !== d.color && guardar(d.id, { color: e.target.value })} aria-label="Color" />
            <Dep codigo={d.codigo} color={d.color} />
            <Input defaultValue={d.nombre} onBlur={(e) => e.target.value !== d.nombre && e.target.value.trim() && guardar(d.id, { nombre: e.target.value })} />
          </div>))}
      </div>
    </Tarjeta>
  );
}

function TiposTramite() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data: deps = [] } = useDepartamentos();
  const { data = [], isLoading } = useTiposTramite();
  const [dep, setDep] = useState('');
  const [editar, setEditar] = useState<any>(undefined);
  const [tareas, setTareas] = useState<{ titulo: string; dias: number }[]>([]);
  const abrir = (t: any) => { setTareas(t?.tareas_plantilla ?? []); setEditar(t); };
  const borrar = async (t: any) => { try { const r = await api.del(`/maestros/tipos-tramite/${t.id}`); aviso.ok(r.mensaje ?? 'Tipo eliminado'); void qc.invalidateQueries({ queryKey: ['tipos-tramite'] }); } catch (e) { aviso.error(e); } };
  if (isLoading) return <Cargando />;
  return (
    <Tarjeta titulo="Tipos de trámite (plantillas de automatización)" acciones={<>
      <Select className="w-48" value={dep} onChange={(e) => setDep(e.target.value)} vacio="Todos" opciones={deps.map((d) => [d.id, d.nombre])} />
      <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => abrir(null)}>Nuevo</Boton></>}>
      <Tabla filas={data.filter((t: any) => !dep || t.departamento_id === Number(dep))} onFila={abrir} columnas={[
        { clave: 'dep', titulo: 'Dep.', render: (t) => <Dep codigo={t.departamento_codigo} color={t.color} /> },
        { clave: 'nombre', titulo: 'Trámite', render: (t) => <div className={t.activo ? '' : 'opacity-50'}><div className="font-medium">{t.nombre}</div><div className="font-mono text-[11px] text-slate-500">{t.codigo}</div></div> },
        { clave: 'plazo', titulo: 'Plazo', oculta: 'sm', render: (t) => t.plazo_dias ? `${t.plazo_dias} d ${t.plazo_habiles ? 'háb.' : 'nat.'}` : '—' },
        { clave: 'auto', titulo: 'Automatiza', oculta: 'md', render: (t) => <span className="text-xs">{t.tareas_plantilla.length} tareas · {t.documentos_requeridos.length} documentos</span> },
        { clave: 'hon', titulo: 'Honorarios', oculta: 'lg', className: 'text-right', render: (t) => t.honorarios_defecto ? fEur(t.honorarios_defecto) : '—' },
        { clave: 'acc', titulo: '', render: (t) => <Boton tam="sm" variante="fantasma" onClick={(e) => { e.stopPropagation(); void borrar(t); }}><Trash2 className="size-3.5 text-red-600" /></Boton> },
      ]} />
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? `Trámite ${editar.codigo}` : 'Nuevo tipo de trámite'} ancho="max-w-3xl"
        inicial={editar ? { ...editar, documentos: (editar.documentos_requeridos ?? []).join('\n') } : { activo: true, plazo_habiles: true }}
        campos={[
          { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento', requerido: true, ancho: 1 },
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 1 }, { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox', ancho: 1 },
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 3 },
          { nombre: 'plazo_dias', etiqueta: 'Plazo (días)', tipo: 'number', ancho: 1 }, { nombre: 'plazo_habiles', etiqueta: 'Días hábiles (art. 30 LPAC)', tipo: 'checkbox', ancho: 1 },
          { nombre: 'honorarios_defecto', etiqueta: 'Honorarios por defecto (€)', tipo: 'number', paso: '0.01', ancho: 1 },
          { nombre: 'base_legal', etiqueta: 'Base legal', tipo: 'textarea', ancho: 3 },
          { nombre: 'documentos', etiqueta: 'Documentación requerida (una por línea)', tipo: 'textarea', ancho: 3 },
        ]}
        despues={() => (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600">Tareas que se crean automáticamente (días desde la apertura)</span>
            <div className="space-y-1.5">{tareas.map((t, i) => (
              <div key={i} className="flex gap-2"><Input value={t.titulo} onChange={(e) => setTareas(tareas.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))} />
                <Input type="number" className="w-24" value={t.dias} onChange={(e) => setTareas(tareas.map((x, j) => (j === i ? { ...x, dias: Number(e.target.value) } : x)))} />
                <Boton type="button" variante="fantasma" onClick={() => setTareas(tareas.filter((_, j) => j !== i))}><Trash2 className="size-4 text-red-600" /></Boton></div>))}
              <Boton type="button" tam="sm" variante="secundario" icono={<Plus className="size-3.5" />} onClick={() => setTareas([...tareas, { titulo: '', dias: 0 }])}>Añadir tarea</Boton></div>
          </div>)}
        onGuardar={async (v) => {
          const d = { departamento_id: v.departamento_id, codigo: v.codigo, nombre: v.nombre, plazo_dias: v.plazo_dias, plazo_habiles: !!v.plazo_habiles, base_legal: v.base_legal,
            honorarios_defecto: v.honorarios_defecto, activo: !!v.activo, tareas_plantilla: tareas.filter((t) => t.titulo.trim()),
            documentos_requeridos: String(v.documentos ?? '').split('\n').map((s) => s.trim()).filter(Boolean) };
          if (editar) await api.put(`/maestros/tipos-tramite/${editar.id}`, d); else await api.post('/maestros/tipos-tramite', d);
          aviso.ok('Tipo de trámite guardado'); void qc.invalidateQueries({ queryKey: ['tipos-tramite'] });
        }} />
    </Tarjeta>
  );
}

function AvisosFestivos() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data, isLoading } = useConfig();
  const [dias, setDias] = useState('');
  const [critico, setCritico] = useState(3);
  const [festivos, setFestivos] = useState('');
  useEffect(() => { if (data) { setDias((data.avisos?.dias ?? [30, 15, 7, 3, 1]).join(', ')); setCritico(data.avisos?.critico_dias ?? 3); setFestivos((data.festivos ?? []).join('\n')); } }, [data]);
  if (isLoading) return <Cargando />;
  const guardar = async (clave: string, valor: any) => { try { await api.put(`/maestros/configuracion/${clave}`, valor); aviso.ok('Configuración guardada'); void qc.invalidateQueries({ queryKey: ['configuracion'] }); } catch (e) { aviso.error(e); } };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Tarjeta titulo="Avisos de vencimiento por defecto">
        <div className="space-y-3 p-4">
          <Campo etiqueta="Días de antelación (separados por comas)"><Input value={dias} onChange={(e) => setDias(e.target.value)} /></Campo>
          <Campo etiqueta="Destacar como crítico cuando falten (días)"><Input type="number" value={critico} onChange={(e) => setCritico(Number(e.target.value))} /></Campo>
          <Boton onClick={() => guardar('avisos', { dias: dias.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x)), critico_dias: critico })}>Guardar</Boton>
        </div>
      </Tarjeta>
      <Tarjeta titulo="Calendario de días inhábiles">
        <div className="space-y-3 p-4">
          <p className="text-xs text-slate-600">Festivos nacionales, autonómicos y locales (AAAA-MM-DD, uno por línea). Se usan para calcular plazos en días hábiles (art. 30 Ley 39/2015) y trasladar vencimientos fiscales al siguiente día hábil. Añada los festivos de su comunidad autónoma y municipio según los calendarios oficiales publicados cada año.</p>
          <Textarea rows={10} className="font-mono text-xs" value={festivos} onChange={(e) => setFestivos(e.target.value)} />
          <Boton onClick={() => guardar('festivos', festivos.split('\n').map((x) => x.trim()).filter(Boolean))}>Guardar festivos</Boton>
        </div>
      </Tarjeta>
    </div>
  );
}

function Auditoria() {
  const { data: usuarios = [] } = useUsuariosBasico();
  const [f, setF] = useState<Record<string, any>>({});
  const [pagina, setPagina] = useState(1);
  const { data, isLoading, error } = useQuery({ queryKey: ['auditoria', f, pagina], queryFn: () => api.get<any>(`/admin/auditoria${qs({ ...f, pagina, por_pagina: 50 })}`) });
  return (
    <Tarjeta titulo="Registro de accesos y modificaciones">
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-5">
        <Select value={f.usuario_id ?? ''} onChange={(e) => setF({ ...f, usuario_id: e.target.value })} vacio="Todos los usuarios" opciones={usuarios.map((u: any) => [u.id, u.nombre])} />
        <Select value={f.accion ?? ''} onChange={(e) => setF({ ...f, accion: e.target.value })} vacio="Todas las acciones" opciones={['login', 'login_fallido', 'logout', 'ver', 'crear', 'modificar', 'eliminar', 'exportar', 'descargar', 'emitir', 'acceso_denegado', 'bloquear', 'anonimizar'].map((a) => [a, a.replace(/_/g, ' ')])} />
        <Input placeholder="Entidad (cliente, expediente…)" value={f.entidad ?? ''} onChange={(e) => setF({ ...f, entidad: e.target.value })} />
        <Input type="date" value={f.desde ?? ''} onChange={(e) => setF({ ...f, desde: e.target.value })} />
        <Input type="date" value={f.hasta ?? ''} onChange={(e) => setF({ ...f, hasta: e.target.value })} />
      </div>
      {isLoading ? <Cargando /> : error ? <ErrorCaja error={error} /> : <>
        <Tabla filas={data.datos} columnas={[
          { clave: 'fecha', titulo: 'Fecha', render: (a) => <span className="whitespace-nowrap text-xs">{fFechaHora(a.created_at)}</span> },
          { clave: 'usuario', titulo: 'Usuario', render: (a) => <span className="text-xs">{a.usuario ?? '—'}</span> },
          { clave: 'accion', titulo: 'Acción', render: (a) => <Insignia className={a.accion.includes('denegado') || a.accion.includes('fallido') ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'}>{a.accion.replace(/_/g, ' ')}</Insignia> },
          { clave: 'entidad', titulo: 'Entidad', render: (a) => <span className="text-xs">{a.entidad}{a.entidad_id && ` #${a.entidad_id}`}</span> },
          { clave: 'ip', titulo: 'IP', oculta: 'md', render: (a) => <span className="font-mono text-[11px]">{a.ip}</span> },
          { clave: 'detalle', titulo: 'Detalle', oculta: 'lg', render: (a) => <span className="block max-w-md truncate font-mono text-[11px] text-slate-500" title={JSON.stringify(a.detalle)}>{a.detalle ? JSON.stringify(a.detalle) : ''}</span> },
        ]} />
        <Paginador pagina={pagina} total={data.total} porPagina={50} onPagina={setPagina} />
      </>}
    </Tarjeta>
  );
}

function Sesiones() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data = [], isLoading } = useQuery({ queryKey: ['sesiones-activas'], queryFn: () => api.get<any[]>('/admin/sesiones') });
  const revocar = async (s: any) => { try { await api.del(`/admin/sesiones/${s.id}`); aviso.ok('Sesión cerrada'); void qc.invalidateQueries({ queryKey: ['sesiones-activas'] }); } catch (e) { aviso.error(e); } };
  return (
    <Tarjeta titulo="Sesiones activas">
      {isLoading ? <Cargando /> : <Tabla filas={data} vacio="Sin sesiones activas" columnas={[
        { clave: 'nombre', titulo: 'Usuario', render: (s) => <div><div className="font-medium">{s.nombre}</div><div className="text-xs text-slate-500">{s.email}</div></div> },
        { clave: 'inicio', titulo: 'Inicio', render: (s) => fFechaHora(s.created_at) },
        { clave: 'act', titulo: 'Última actividad', render: (s) => fFechaHora(s.ultima_actividad) },
        { clave: 'ip', titulo: 'IP / navegador', oculta: 'md', render: (s) => <span className="block max-w-xs truncate text-xs" title={s.user_agent}>{s.ip} · {s.user_agent}</span> },
        { clave: 'acc', titulo: '', render: (s) => <Boton tam="sm" variante="secundario" onClick={() => revocar(s)}>Cerrar sesión</Boton> },
      ]} />}
    </Tarjeta>
  );
}

function Conservacion() {
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { data, isLoading, error } = useQuery({ queryKey: ['conservacion'], queryFn: () => api.get<any>('/admin/conservacion') });
  const [cfg, setCfg] = useState<any>({});
  useEffect(() => { if (data) setCfg(data.configuracion); }, [data]);
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const guardar = async () => { try { await api.put('/maestros/configuracion/conservacion', cfg); aviso.ok('Política de conservación guardada'); void qc.invalidateQueries({ queryKey: ['conservacion'] }); } catch (e) { aviso.error(e); } };
  const purgar = async () => {
    if (!(await confirmar({ titulo: 'Purgar registro de auditoría', mensaje: `Se eliminarán los registros de auditoría de más de ${cfg.anios_auditoria} años.`, peligro: true, boton: 'Purgar' }))) return;
    try { const r = await api.post('/admin/auditoria/purgar'); aviso.ok(`${r.eliminados} registros eliminados`); } catch (e) { aviso.error(e); }
  };
  const n = (k: string, et: string, ayuda: string) => <Campo etiqueta={et} ayuda={ayuda}><Input type="number" value={cfg[k] ?? ''} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} /></Campo>;
  const lista = (filas: any[], vacio: string, fecha: string) => filas.length ? (
    <Tabla filas={filas} columnas={[
      { clave: 'codigo', titulo: 'Código', render: (c) => <span className="font-mono text-xs">{c.codigo}</span> },
      { clave: 'nombre', titulo: 'Cliente', render: (c) => <Link className="text-marca-700 hover:underline" to={`/clientes/${c.id}?pestana=rgpd`}>{c.nombre}</Link> },
      { clave: 'fecha', titulo: 'Fecha', render: (c) => fFecha(c[fecha]) },
    ]} />) : <Vacio texto={vacio} />;
  return (
    <div className="space-y-4">
      <Tarjeta titulo="Política de conservación y supresión">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {n('anios_clientes_inactivos', 'Bloquear clientes inactivos tras (años)', 'Prescripción de acciones personales: 5 años (art. 1964.2 CC); 6 años documentación mercantil (art. 30 CCom)')}
          {n('anios_facturas', 'Conservar facturas (años)', 'Mínimo 4 años (arts. 66 y 70 LGT); 6 años (art. 30 CCom)')}
          {n('anios_blanqueo', 'Diligencia debida PBC (años)', '10 años (art. 25 Ley 10/2010)')}
          {n('anios_auditoria', 'Conservar auditoría (años)', 'Registro de accesos y modificaciones')}
        </div>
        <div className="flex justify-between border-t border-slate-100 p-3"><Boton variante="secundario" icono={<Trash2 className="size-4" />} onClick={purgar}>Purgar auditoría antigua</Boton><Boton onClick={guardar}>Guardar política</Boton></div>
      </Tarjeta>
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo={<span className="flex items-center gap-1"><ShieldAlert className="size-4 text-amber-600" />Candidatos a bloqueo</span>}>{lista(data.candidatos_bloqueo, 'Ningún cliente inactivo supera el plazo', 'fecha_baja')}</Tarjeta>
        <Tarjeta titulo="Clientes bloqueados (art. 32 LOPDGDD)">{lista(data.bloqueados, 'No hay clientes bloqueados', 'bloqueado_at')}</Tarjeta>
        <Tarjeta titulo="Candidatos a supresión / anonimización">{lista(data.candidatos_supresion, 'Ninguno ha superado los plazos de conservación', 'bloqueado_at')}</Tarjeta>
      </div>
    </div>
  );
}

export default function Administracion() {
  const { puede } = useAuth();
  const [sp, setSp] = useSearchParams();
  const pestanas = [
    ...(puede('configurar') ? [{ id: 'sistema', titulo: 'Sistema y automatizaciones' }, { id: 'despacho', titulo: 'Datos del despacho' }, { id: 'departamentos', titulo: 'Departamentos' },
      { id: 'tramites', titulo: 'Tipos de trámite' }, { id: 'avisos', titulo: 'Avisos y festivos' }] : []),
    ...(puede('ver_auditoria') ? [{ id: 'auditoria', titulo: 'Auditoría' }] : []),
    ...(puede('gestionar_usuarios') ? [{ id: 'sesiones', titulo: 'Sesiones' }] : []),
    ...(puede('admin') ? [{ id: 'rgpd', titulo: 'Protección de datos' }] : []),
  ];
  const activa = pestanas.find((p) => p.id === sp.get('pestana'))?.id ?? pestanas[0]?.id;
  return (
    <div>
      <Cabecera titulo="Administración" subtitulo="Configuración, seguridad, auditoría y cumplimiento RGPD / LOPDGDD" />
      <Pestanas pestanas={pestanas} activa={activa} onCambio={(p) => setSp({ pestana: p }, { replace: true })} />
      {activa === 'sistema' && <Sistema />}
      {activa === 'despacho' && <Despacho />}
      {activa === 'departamentos' && <Departamentos />}
      {activa === 'tramites' && <TiposTramite />}
      {activa === 'avisos' && <AvisosFestivos />}
      {activa === 'auditoria' && <Auditoria />}
      {activa === 'sesiones' && <Sesiones />}
      {activa === 'rgpd' && <Conservacion />}
    </div>
  );
}
