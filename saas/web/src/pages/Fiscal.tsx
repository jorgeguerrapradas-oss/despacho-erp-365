import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, ChevronRight, FileCheck2, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_PRESENTACION, fEur, fFecha } from '../lib/formato';
import { Boton, Campo, Cargando, Input, Insignia, Mapa, Select, Tabla, Tarjeta, cx, useAviso, useConfirmar } from '../components/ui';
import { PaginaDepartamento } from '../components/departamento';
import { ObligacionesCliente, useObligaciones } from '../components/fiscal';
import { ModalFormulario } from '../components/Formulario';
import { SelectorCliente } from '../components/selectores';

const SIGUIENTE: Record<string, [string, string]> = {
  pendiente_documentacion: ['documentacion_recibida', 'Doc. recibida'], documentacion_recibida: ['revisada', 'Revisada'], revisada: ['presentada', 'Presentada'],
};
const RESULTADOS: [string, string][] = [['ingresar', 'A ingresar'], ['devolver', 'A devolver'], ['compensar', 'A compensar'], ['cero', 'Sin actividad / cero'], ['domiciliado', 'Domiciliado'], ['aplazado', 'Aplazado / fraccionado']];
const ANIO = new Date().getFullYear();

function Presentaciones() {
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [f, setF] = useState<Record<string, any>>({ ejercicio: ANIO });
  const [editar, setEditar] = useState<any>(null);
  const { data: resumen = [] } = useQuery({ queryKey: ['fiscal-resumen'], queryFn: () => api.get<any[]>('/fiscal/resumen') });
  const { data = [], isLoading } = useQuery({ queryKey: ['presentaciones', f], queryFn: () => api.get<any[]>(`/fiscal/presentaciones${qs(f)}`) });
  const avanzar = async (p: any) => {
    const [estado] = SIGUIENTE[p.estado];
    if (estado === 'presentada') { setEditar({ ...p, estado }); return; }
    try { await api.put(`/fiscal/presentaciones/${p.id}`, { estado }); aviso.ok(`Modelo ${p.modelo} · ${p.cliente}: ${ESTADOS_PRESENTACION[estado].t}`); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div className="space-y-4">
      {resumen.length > 0 && <div className="scroll-fino flex gap-3 overflow-x-auto pb-1">
        {resumen.map((r) => {
          const pct = r.total ? Math.round((r.presentadas / r.total) * 100) : 0;
          return (
            <button key={r.calendario_id} onClick={() => setF({ ejercicio: r.ejercicio, periodo: r.periodo, modelo: r.modelo })}
              className={cx('min-w-[190px] rounded-xl border bg-white p-3 text-left shadow-sm hover:border-emerald-500', r.dias < 0 && r.presentadas < r.total ? 'border-red-300' : r.dias <= 7 ? 'border-orange-300' : 'border-slate-200')}>
              <div className="flex items-center justify-between"><span className="font-mono text-lg font-bold">{r.modelo}</span><span className="text-xs text-slate-500">{r.periodo}/{r.ejercicio}</span></div>
              <div className={cx('text-xs', r.dias < 0 ? 'text-red-700' : r.dias <= 7 ? 'text-orange-600' : 'text-slate-500')}>Vence {fFecha(r.fecha_limite)} {r.dias >= 0 ? `(${r.dias} d)` : '(vencido)'}</div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
              <div className="mt-1 text-[11px] text-slate-600">{r.presentadas}/{r.total} presentadas · {r.pendientes} sin doc. · {r.revisadas} revisadas</div>
            </button>
          );
        })}
      </div>}
      <Tarjeta titulo="Control de presentaciones: documentación recibida → revisada → presentada">
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-3 lg:grid-cols-6">
          <Input type="number" value={f.ejercicio ?? ''} onChange={(e) => setF({ ...f, ejercicio: e.target.value })} placeholder="Ejercicio" />
          <Select value={f.periodo ?? ''} onChange={(e) => setF({ ...f, periodo: e.target.value })} vacio="Todos los periodos" opciones={['1T', '2T', '3T', '4T', '0A', '1P', '2P', '3P', ...Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))].map((p) => [p, p])} />
          <Input value={f.modelo ?? ''} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder="Modelo (303, 111…)" />
          <Select value={f.estado ?? ''} onChange={(e) => setF({ ...f, estado: e.target.value })} vacio="Todos los estados" opciones={Object.entries(ESTADOS_PRESENTACION).map(([k, v]) => [k, v.t])} />
          <div className="sm:col-span-2"><SelectorCliente valor={f.cliente_id} onCambio={(v) => setF({ ...f, cliente_id: v })} /></div>
        </div>
        {isLoading ? <Cargando /> : <Tabla filas={data} vacio="No hay presentaciones con estos filtros. Genere el calendario y asigne obligaciones a los clientes." columnas={[
          { clave: 'modelo', titulo: 'Modelo', render: (p) => <div><span className="font-mono font-bold">{p.modelo}</span> <span className="text-xs text-slate-500">{p.periodo}/{p.ejercicio}</span></div> },
          { clave: 'cliente', titulo: 'Cliente', render: (p) => <div><div className="text-sm">{p.cliente}</div>{p.expediente_numero && <button className="font-mono text-[11px] text-marca-700 hover:underline" onClick={() => nav(`/expedientes/${p.expediente_id}`)}>{p.expediente_numero}</button>}</div> },
          { clave: 'limite', titulo: 'Fecha límite', render: (p) => <span className={cx(!['presentada', 'no_procede'].includes(p.estado) && p.dias_restantes < 0 && 'font-semibold text-red-700', !['presentada', 'no_procede'].includes(p.estado) && p.dias_restantes >= 0 && p.dias_restantes <= 7 && 'font-semibold text-orange-600')}>{fFecha(p.fecha_limite)}</span> },
          { clave: 'responsable', titulo: 'Responsable', oculta: 'lg' },
          { clave: 'docs', titulo: 'Doc. pdte.', oculta: 'md', className: 'text-center', render: (p) => p.docs_pendientes ? <Insignia className="bg-amber-100 text-amber-800">{p.docs_pendientes}</Insignia> : '—' },
          { clave: 'estado', titulo: 'Estado', render: (p) => <div><Mapa mapa={ESTADOS_PRESENTACION} valor={p.estado} />{p.resultado && <div className="text-[11px] text-slate-500">{RESULTADOS.find(([k]) => k === p.resultado)?.[1]}{p.importe != null && ` · ${fEur(p.importe)}`}</div>}</div> },
          { clave: 'acc', titulo: '', render: (p) => puede('escribir') && (
            <div className="flex justify-end gap-1">
              {SIGUIENTE[p.estado] && <Boton tam="sm" variante={SIGUIENTE[p.estado][0] === 'presentada' ? 'exito' : 'secundario'} onClick={() => avanzar(p)}>{SIGUIENTE[p.estado][1]}<ChevronRight className="size-3" /></Boton>}
              <Boton tam="sm" variante="fantasma" title="Detalle" onClick={() => setEditar(p)}><Pencil className="size-3.5" /></Boton>
            </div>) },
        ]} />}
      </Tarjeta>
      <ModalFormulario abierto={!!editar} onCerrar={() => setEditar(null)} titulo={`Modelo ${editar?.modelo ?? ''} ${editar?.periodo ?? ''}/${editar?.ejercicio ?? ''} · ${editar?.cliente ?? ''}`}
        inicial={editar ?? {}}
        campos={[
          { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, opciones: Object.entries(ESTADOS_PRESENTACION).map(([k, v]) => [k, v.t]) },
          { nombre: 'resultado', etiqueta: 'Resultado', tipo: 'select', opciones: RESULTADOS },
          { nombre: 'fecha_recepcion', etiqueta: 'Documentación recibida', tipo: 'date', ancho: 1 },
          { nombre: 'fecha_revision', etiqueta: 'Revisada', tipo: 'date', ancho: 1 },
          { nombre: 'fecha_presentacion', etiqueta: 'Presentada', tipo: 'date', ancho: 1 },
          { nombre: 'importe', etiqueta: 'Importe (€)', tipo: 'number', paso: '0.01', ancho: 1 },
          { nombre: 'csv_justificante', etiqueta: 'CSV / nº justificante', ancho: 2, ayuda: 'Se copia al nº de registro del expediente' },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => {
          await api.put(`/fiscal/presentaciones/${editar.id}`, { estado: v.estado, resultado: v.resultado, fecha_recepcion: v.fecha_recepcion || undefined, fecha_revision: v.fecha_revision || undefined,
            fecha_presentacion: v.fecha_presentacion || undefined, importe: v.importe === '' ? null : v.importe, csv_justificante: v.csv_justificante, observaciones: v.observaciones });
          aviso.ok('Presentación actualizada'); void qc.invalidateQueries();
        }} />
    </div>
  );
}

function CalendarioFiscal() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [ejercicio, setEjercicio] = useState(ANIO);
  const [editar, setEditar] = useState<any>(undefined);
  const { data: obls = [] } = useObligaciones();
  const { data = [], isLoading } = useQuery({ queryKey: ['calendario-fiscal', ejercicio], queryFn: () => api.get<any[]>(`/fiscal/calendario?ejercicio=${ejercicio}`) });
  const generar = async () => {
    try { const r = await api.post('/fiscal/calendario/generar', { ejercicio }); aviso.ok(`${r.creados} periodos creados para ${ejercicio}`); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  const generarPresentaciones = async (k: any) => {
    try { const r = await api.post('/fiscal/presentaciones/generar', { calendario_id: k.id }); aviso.ok(`${r.creadas} presentaciones y expedientes generados`); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  const eliminar = async (k: any) => {
    if (!(await confirmar({ titulo: 'Eliminar periodo', mensaje: `¿Eliminar ${k.modelo} ${k.periodo}/${k.ejercicio}?`, peligro: true }))) return;
    try { await api.del(`/fiscal/calendario/${k.id}`); aviso.ok('Periodo eliminado'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <Tarjeta titulo="Calendario fiscal configurable" acciones={<>
      <Input type="number" className="w-24" value={ejercicio} onChange={(e) => setEjercicio(Number(e.target.value))} />
      {puede('configurar') && <><Boton tam="sm" variante="secundario" icono={<CalendarPlus className="size-3.5" />} onClick={generar}>Generar plazos {ejercicio}</Boton>
        <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => setEditar(null)}>Añadir</Boton></>}
    </>}>
      <p className="border-b border-slate-100 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">Plazos por defecto: trimestrales del 1 al 20 de abril, julio y octubre; el 4T, hasta el 30 de enero en IVA (art. 71.4 RD 1624/1992) y pagos fraccionados (art. 111.1 RD 439/2007), y hasta el 20 de enero en retenciones (art. 108.1 RD 439/2007). Si el último día es inhábil, se traslada al siguiente hábil. Revise cada año la Orden de modelos y ajuste aquí las fechas: el cambio se propaga a expedientes y avisos.</p>
      {isLoading ? <Cargando /> : <Tabla filas={data} vacio="No hay periodos para este ejercicio. Pulse «Generar plazos»." columnas={[
        { clave: 'modelo', titulo: 'Modelo', render: (k) => <div><span className="font-mono font-bold">{k.modelo}</span> <span className="text-xs text-slate-500">{k.nombre}</span></div> },
        { clave: 'periodo', titulo: 'Periodo', render: (k) => `${k.periodo}/${k.ejercicio}` },
        { clave: 'plazo', titulo: 'Plazo', render: (k) => <span>{fFecha(k.fecha_inicio)} – <b>{fFecha(k.fecha_limite)}</b></span> },
        { clave: 'pres', titulo: 'Presentaciones', oculta: 'sm', render: (k) => k.presentaciones ? `${k.presentadas}/${k.presentaciones}` : '—' },
        { clave: 'acc', titulo: '', render: (k) => (
          <div className="flex justify-end gap-1">
            {puede('escribir') && <Boton tam="sm" variante="secundario" icono={<Wand2 className="size-3.5" />} title="Crear las presentaciones y expedientes de los clientes con esta obligación" onClick={() => generarPresentaciones(k)}>Generar</Boton>}
            {puede('configurar') && <Boton tam="sm" variante="fantasma" onClick={() => setEditar(k)}><Pencil className="size-3.5" /></Boton>}
            {puede('configurar') && !k.presentaciones && <Boton tam="sm" variante="fantasma" onClick={() => eliminar(k)}><Trash2 className="size-3.5 text-red-600" /></Boton>}
          </div>) },
      ]} />}
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? `Plazo ${editar.modelo} ${editar.periodo}/${editar.ejercicio}` : 'Nuevo periodo'}
        inicial={editar ?? { ejercicio }}
        campos={editar ? [
          { nombre: 'fecha_inicio', etiqueta: 'Inicio', tipo: 'date' }, { nombre: 'fecha_limite', etiqueta: 'Fecha límite', tipo: 'date', requerido: true },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ] : [
          { nombre: 'obligacion_id', etiqueta: 'Modelo', tipo: 'select', requerido: true, ancho: 3, opciones: obls.map((o) => [o.id, `${o.modelo} · ${o.nombre}`]) },
          { nombre: 'ejercicio', etiqueta: 'Ejercicio', tipo: 'number', requerido: true, ancho: 1 }, { nombre: 'periodo', etiqueta: 'Periodo', requerido: true, ancho: 1, placeholder: '1T' },
          { nombre: 'fecha_inicio', etiqueta: 'Inicio', tipo: 'date', ancho: 1 }, { nombre: 'fecha_limite', etiqueta: 'Fecha límite', tipo: 'date', requerido: true, ancho: 1 },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => {
          if (editar) await api.put(`/fiscal/calendario/${editar.id}`, { fecha_inicio: v.fecha_inicio, fecha_limite: v.fecha_limite, observaciones: v.observaciones });
          else await api.post('/fiscal/calendario', v);
          aviso.ok('Calendario actualizado'); void qc.invalidateQueries();
        }} />
    </Tarjeta>
  );
}

function Modelos() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [editar, setEditar] = useState<any>(undefined);
  const { data = [], isLoading } = useObligaciones();
  if (isLoading) return <Cargando />;
  return (
    <Tarjeta titulo="Catálogo de modelos y obligaciones" acciones={puede('configurar') && <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => setEditar(null)}>Nuevo modelo</Boton>}>
      <Tabla filas={data} onFila={puede('configurar') ? setEditar : undefined} columnas={[
        { clave: 'modelo', titulo: 'Modelo', render: (o) => <span className="font-mono font-bold">{o.modelo}</span> },
        { clave: 'nombre', titulo: 'Obligación' },
        { clave: 'periodicidad', titulo: 'Periodicidad', render: (o) => <span className="capitalize">{o.periodicidad}</span> },
        { clave: 'clientes', titulo: 'Clientes', className: 'text-center' },
        { clave: 'base_legal', titulo: 'Base legal', oculta: 'md', render: (o) => <span className="text-xs text-slate-600">{o.base_legal}</span> },
        { clave: 'activo', titulo: '', render: (o) => !o.activo && <Insignia className="bg-slate-100 text-slate-500">Inactivo</Insignia> },
      ]} />
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? `Modelo ${editar.modelo}` : 'Nuevo modelo'} inicial={editar ?? { periodicidad: 'trimestral', activo: true }}
        campos={[
          { nombre: 'modelo', etiqueta: 'Modelo', requerido: true, ancho: 1 }, { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 2 },
          { nombre: 'periodicidad', etiqueta: 'Periodicidad', tipo: 'select', requerido: true, ancho: 1, opciones: [['mensual', 'Mensual'], ['trimestral', 'Trimestral'], ['anual', 'Anual']] },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox', ancho: 1 },
          { nombre: 'base_legal', etiqueta: 'Base legal', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => {
          const d = { modelo: v.modelo, nombre: v.nombre, periodicidad: v.periodicidad, activo: !!v.activo, base_legal: v.base_legal };
          if (editar) await api.put(`/fiscal/obligaciones/${editar.id}`, d); else await api.post('/fiscal/obligaciones', d);
          aviso.ok('Modelo guardado'); void qc.invalidateQueries();
        }} />
    </Tarjeta>
  );
}

export default function Fiscal() {
  return (
    <PaginaDepartamento codigo="FIS" subtitulo="IVA, IRPF, Sociedades, retenciones, pagos fraccionados, contabilidad, requerimientos, aplazamientos y recursos"
      filtrosExtra={(f, set) => <>
        <Campo etiqueta="Modelo"><Input value={f.modelo_tributario ?? ''} onChange={(e) => set('modelo_tributario', e.target.value)} placeholder="303" /></Campo>
        <Campo etiqueta="Ejercicio"><Input type="number" value={f.ejercicio ?? ''} onChange={(e) => set('ejercicio', e.target.value)} /></Campo>
      </>}
      columnasExtra={[{ clave: 'modelo', titulo: 'Modelo', oculta: 'lg', render: (e) => e.modelo_tributario ? <span className="font-mono text-xs"><FileCheck2 className="mr-1 inline size-3" />{e.modelo_tributario} {e.periodo}/{e.ejercicio}</span> : '—' }]}
      pestanas={[
        { id: 'presentaciones', titulo: 'Control de presentaciones', contenido: () => <Presentaciones /> },
        { id: 'calendario-fiscal', titulo: 'Calendario fiscal', contenido: () => <CalendarioFiscal /> },
        { id: 'obligaciones', titulo: 'Obligaciones por cliente', contenido: () => <Tarjeta><ObligacionesCliente /></Tarjeta> },
        { id: 'modelos', titulo: 'Modelos', contenido: () => <Modelos /> },
      ]} />
  );
}
