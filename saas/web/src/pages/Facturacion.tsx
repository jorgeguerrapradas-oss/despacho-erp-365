import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, FileText, Plus, Receipt, Search, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDepartamentos } from '../lib/datos';
import { ESTADOS_FACTURA, fEur, fFecha } from '../lib/formato';
import { Boton, Cabecera, Cargando, Input, Insignia, Kpi, Mapa, Paginador, Pestanas, Select, Tabla, Tarjeta, useAviso, useConfirmar } from '../components/ui';
import { TablaFacturas } from '../components/facturas';
import { SelectorCliente } from '../components/selectores';
import { ModalFormulario } from '../components/Formulario';
import { ESTADOS_PRESUPUESTO } from './FacturaFicha';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const ANIO = new Date().getFullYear();

function Resumen() {
  const [anio, setAnio] = useState(ANIO);
  const nav = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ['facturacion-resumen', anio], queryFn: () => api.get<any>(`/facturacion/resumen?anio=${anio}`) });
  if (isLoading) return <Cargando />;
  const k = data.kpis;
  const mensual = data.mensual.map((m: any) => ({ ...m, mes: MESES[m.mes - 1], ingresos: Number(m.ingresos), gastos: Number(m.gastos), cobros: Number(m.cobros) }));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><span className="text-sm text-slate-600">Ejercicio</span><Input type="number" className="w-24" value={anio} onChange={(e) => setAnio(Number(e.target.value))} /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi titulo={`Facturado ${anio} (base)`} valor={fEur(k.facturado_anio)} icono={<TrendingUp className="size-5" />} color="#059669" />
        <Kpi titulo={`Gastos ${anio} (base)`} valor={fEur(k.gastos_anio)} icono={<TrendingDown className="size-5" />} color="#d97706" />
        <Kpi titulo="Resultado" valor={fEur(Number(k.facturado_anio) - Number(k.gastos_anio))} icono={<Wallet className="size-5" />} color="#2563eb" />
        <Kpi titulo="Pendiente de cobro" valor={fEur(k.pendiente_cobro)} icono={<Receipt className="size-5" />} color="#dc2626" onClick={() => nav('/facturacion?pestana=facturas&pendientes=true')} />
        <Kpi titulo="Impagado (vencido)" valor={fEur(k.impagado)} detalle={`${k.borradores} borradores sin emitir`} icono={<AlertTriangle className="size-5" />} color="#b91c1c" onClick={() => nav('/facturacion?pestana=facturas&estado=impagada')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Ingresos, gastos y cobros por mes" className="lg:col-span-2">
          <div className="h-72 p-2"><ResponsiveContainer><BarChart data={mensual}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" fontSize={11} /><YAxis fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
            <Tooltip formatter={(v: any) => fEur(v)} /><Legend /><Bar dataKey="ingresos" name="Ingresos" fill="#059669" radius={[3, 3, 0, 0]} /><Bar dataKey="gastos" name="Gastos" fill="#f59e0b" radius={[3, 3, 0, 0]} /><Bar dataKey="cobros" name="Cobros" fill="#2563eb" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Tarjeta>
        <Tarjeta titulo="Ingresos por departamento">
          <div className="h-72 p-2"><ResponsiveContainer><PieChart><Pie data={data.por_departamento.map((d: any) => ({ ...d, ingresos: Number(d.ingresos) }))} dataKey="ingresos" nameKey="nombre" innerRadius={50} outerRadius={90} paddingAngle={2}>
            {data.por_departamento.map((d: any) => <Cell key={d.codigo} fill={d.color} />)}</Pie><Tooltip formatter={(v: any) => fEur(v)} /><Legend /></PieChart></ResponsiveContainer></div>
        </Tarjeta>
      </div>
      <Tarjeta titulo={`Ingresos por cliente (${anio}, 10 principales)`}>
        <Tabla filas={data.por_cliente} onFila={(c) => nav(`/clientes/${c.id}?pestana=facturacion`)} columnas={[
          { clave: 'codigo', titulo: 'Código', render: (c) => <span className="font-mono text-xs">{c.codigo}</span> }, { clave: 'nombre', titulo: 'Cliente' },
          { clave: 'ingresos', titulo: 'Facturado (base)', className: 'text-right', render: (c) => <b>{fEur(c.ingresos)}</b> },
          { clave: 'pendiente', titulo: 'Pendiente', className: 'text-right', render: (c) => Number(c.pendiente) > 0 ? <span className="text-red-700">{fEur(c.pendiente)}</span> : '—' },
        ]} />
      </Tarjeta>
    </div>
  );
}

function Facturas() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { puede } = useAuth();
  const { data: deps = [] } = useDepartamentos();
  const f = Object.fromEntries(['q', 'estado', 'departamento_id', 'cliente_id', 'desde', 'hasta', 'pendientes', 'serie'].map((k) => [k, sp.get(k) ?? '']));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Tarjeta titulo="Facturas emitidas y borradores" acciones={puede('facturar') && <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => nav('/facturacion/facturas/nueva')}>Nueva factura</Boton>}>
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input className="pl-8" placeholder="Número, cliente o NIF…" value={f.q} onChange={(e) => set('q', e.target.value)} /></div>
        <Select value={f.estado} onChange={(e) => set('estado', e.target.value)} vacio="Todos los estados" opciones={Object.entries(ESTADOS_FACTURA).map(([k, v]) => [k, v.t])} />
        <Select value={f.departamento_id} onChange={(e) => set('departamento_id', e.target.value)} vacio="Todos los departamentos" opciones={deps.map((d) => [d.id, d.nombre])} />
        <Input type="date" value={f.desde} onChange={(e) => set('desde', e.target.value)} title="Emitidas desde" />
        <Input type="date" value={f.hasta} onChange={(e) => set('hasta', e.target.value)} title="Emitidas hasta" />
        <div className="lg:col-span-2"><SelectorCliente valor={f.cliente_id ? Number(f.cliente_id) : null} onCambio={(v) => set('cliente_id', v ? String(v) : '')} /></div>
        <Select value={f.serie} onChange={(e) => set('serie', e.target.value)} vacio="Todas las series" opciones={[['F', 'F · Ordinarias'], ['R', 'R · Rectificativas']]} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-marca-700" checked={f.pendientes === 'true'} onChange={(e) => set('pendientes', e.target.checked ? 'true' : '')} />Solo pendientes de cobro</label>
      </div>
      <TablaFacturas filtros={f} />
    </Tarjeta>
  );
}

function Presupuestos() {
  const nav = useNavigate();
  const { puede } = useAuth();
  const [f, setF] = useState<Record<string, any>>({});
  const [pagina, setPagina] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['presupuestos', f, pagina], queryFn: () => api.get<any>(`/facturacion/presupuestos${qs({ ...f, pagina, por_pagina: 25 })}`) });
  return (
    <Tarjeta titulo="Presupuestos" acciones={puede('facturar') && <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => nav('/facturacion/presupuestos/nuevo')}>Nuevo presupuesto</Boton>}>
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-3">
        <Input placeholder="Número o cliente…" value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <Select value={f.estado ?? ''} onChange={(e) => setF({ ...f, estado: e.target.value })} vacio="Todos los estados" opciones={Object.entries(ESTADOS_PRESUPUESTO).map(([k, v]) => [k, v.t])} />
      </div>
      {isLoading ? <Cargando /> : <>
        <Tabla filas={data.datos} vacio="No hay presupuestos" onFila={(p) => nav(`/facturacion/presupuestos/${p.id}`)} columnas={[
          { clave: 'numero', titulo: 'Número', render: (p) => <span className="font-mono text-xs font-semibold">{p.numero}</span> },
          { clave: 'fecha', titulo: 'Fecha', render: (p) => fFecha(p.fecha) },
          { clave: 'cliente', titulo: 'Cliente' },
          { clave: 'exp', titulo: 'Expediente', oculta: 'md', render: (p) => <span className="font-mono text-xs">{p.expediente_numero ?? '—'}</span> },
          { clave: 'valido', titulo: 'Válido hasta', oculta: 'sm', render: (p) => fFecha(p.valido_hasta) },
          { clave: 'total', titulo: 'Total', className: 'text-right', render: (p) => <b>{fEur(p.total)}</b> },
          { clave: 'estado', titulo: 'Estado', render: (p) => <Mapa mapa={ESTADOS_PRESUPUESTO} valor={p.estado} /> },
        ]} />
        <Paginador pagina={pagina} total={data.total} porPagina={25} onPagina={setPagina} />
      </>}
    </Tarjeta>
  );
}

const CATEGORIAS = ['Alquiler', 'Suministros', 'Software y licencias', 'Material de oficina', 'Tasas y aranceles', 'Colegio profesional', 'Seguros', 'Formación', 'Asesoría externa', 'Desplazamientos', 'Otros'];
function Gastos() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [f, setF] = useState<Record<string, any>>({});
  const [pagina, setPagina] = useState(1);
  const [editar, setEditar] = useState<any>(undefined);
  const { data, isLoading } = useQuery({ queryKey: ['gastos', f, pagina], queryFn: () => api.get<any>(`/facturacion/gastos${qs({ ...f, pagina, por_pagina: 25 })}`) });
  const eliminar = async (g: any) => {
    if (!(await confirmar({ titulo: 'Eliminar gasto', mensaje: `¿Eliminar el gasto de ${g.proveedor}?`, peligro: true }))) return;
    try { await api.del(`/facturacion/gastos/${g.id}`); aviso.ok('Gasto eliminado'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <Tarjeta titulo="Gastos" acciones={puede('facturar') && <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => setEditar(null)}>Registrar gasto</Boton>}>
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-4">
        <Input placeholder="Proveedor o concepto…" value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <Select value={f.categoria ?? ''} onChange={(e) => setF({ ...f, categoria: e.target.value })} vacio="Todas las categorías" opciones={CATEGORIAS.map((c) => [c, c])} />
        <Input type="date" value={f.desde ?? ''} onChange={(e) => setF({ ...f, desde: e.target.value })} />
        <Input type="date" value={f.hasta ?? ''} onChange={(e) => setF({ ...f, hasta: e.target.value })} />
      </div>
      {isLoading ? <Cargando /> : <>
        <div className="flex gap-4 border-b border-slate-100 px-4 py-2 text-xs text-slate-600"><span>Base: <b>{fEur(data.totales.base)}</b></span><span>IVA soportado: <b>{fEur(data.totales.iva)}</b></span><span>Total: <b>{fEur(data.totales.total)}</b></span></div>
        <Tabla filas={data.datos} vacio="No hay gastos" onFila={puede('facturar') ? setEditar : undefined} columnas={[
          { clave: 'fecha', titulo: 'Fecha', render: (g) => fFecha(g.fecha) },
          { clave: 'proveedor', titulo: 'Proveedor', render: (g) => <div><div className="font-medium">{g.proveedor}</div><div className="text-xs text-slate-500">{g.nif_proveedor} {g.numero_factura && `· Fra. ${g.numero_factura}`}</div></div> },
          { clave: 'concepto', titulo: 'Concepto', oculta: 'md', render: (g) => <span className="text-xs">{g.concepto}<br /><span className="text-slate-500">{g.categoria}</span></span> },
          { clave: 'dep', titulo: 'Dep.', oculta: 'lg', render: (g) => <span className="text-xs">{g.departamento_codigo ?? 'General'}{g.expediente_numero && ` · ${g.expediente_numero}`}</span> },
          { clave: 'base', titulo: 'Base', oculta: 'sm', className: 'text-right', render: (g) => fEur(g.base) },
          { clave: 'total', titulo: 'Total', className: 'text-right', render: (g) => <b>{fEur(g.total)}</b> },
          { clave: 'pagado', titulo: '', render: (g) => !g.pagado && <Insignia className="bg-amber-100 text-amber-800">Pendiente de pago</Insignia> },
          { clave: 'acc', titulo: '', render: (g) => puede('facturar') && <Boton tam="sm" variante="fantasma" onClick={(e) => { e.stopPropagation(); void eliminar(g); }}>✕</Boton> },
        ]} />
        <Paginador pagina={pagina} total={data.total} porPagina={25} onPagina={setPagina} />
      </>}
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? 'Editar gasto' : 'Registrar gasto'}
        inicial={editar ? { ...editar, base: Number(editar.base), iva_pct: Number(editar.iva_pct) } : { fecha: new Date().toISOString().slice(0, 10), iva_pct: 21, pagado: true }}
        campos={[
          { nombre: 'fecha', etiqueta: 'Fecha', tipo: 'date', requerido: true, ancho: 1 }, { nombre: 'proveedor', etiqueta: 'Proveedor', requerido: true, ancho: 2 },
          { nombre: 'nif_proveedor', etiqueta: 'NIF proveedor', ancho: 1 }, { nombre: 'numero_factura', etiqueta: 'Nº factura', ancho: 1 },
          { nombre: 'categoria', etiqueta: 'Categoría', tipo: 'select', ancho: 1, opciones: CATEGORIAS.map((c) => [c, c]) },
          { nombre: 'concepto', etiqueta: 'Concepto', requerido: true, ancho: 3 },
          { nombre: 'base', etiqueta: 'Base imponible (€)', tipo: 'number', paso: '0.01', requerido: true, ancho: 1 },
          { nombre: 'iva_pct', etiqueta: 'IVA', tipo: 'select', requerido: true, ancho: 1, opciones: [[21, '21 %'], [10, '10 %'], [4, '4 %'], [0, '0 % / exento']] },
          { nombre: 'pagado', etiqueta: 'Pagado', tipo: 'checkbox', ancho: 1 },
          { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento', vacio: 'General' },
          { nombre: 'expediente_id', etiqueta: 'Expediente (opcional)', tipo: 'expediente' },
        ]}
        onGuardar={async (v) => {
          const d = { fecha: v.fecha, proveedor: v.proveedor, nif_proveedor: v.nif_proveedor, numero_factura: v.numero_factura, concepto: v.concepto, categoria: v.categoria,
            departamento_id: v.departamento_id, expediente_id: v.expediente_id, base: v.base, iva_pct: v.iva_pct, pagado: !!v.pagado };
          if (editar) await api.put(`/facturacion/gastos/${editar.id}`, d); else await api.post('/facturacion/gastos', d);
          aviso.ok('Gasto guardado'); void qc.invalidateQueries();
        }} />
    </Tarjeta>
  );
}

function Conceptos() {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [editar, setEditar] = useState<any>(undefined);
  const { data = [], isLoading } = useQuery({ queryKey: ['conceptos'], queryFn: () => api.get<any[]>('/maestros/conceptos') });
  const borrar = async (c: any) => { try { const r = await api.del(`/maestros/conceptos/${c.id}`); aviso.ok(r.desactivado ? 'Concepto en uso: se ha desactivado' : 'Concepto eliminado'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); } };
  return (
    <Tarjeta titulo="Conceptos habituales de facturación" acciones={puede('facturar') && <Boton tam="sm" icono={<Plus className="size-3.5" />} onClick={() => setEditar(null)}>Nuevo concepto</Boton>}>
      {isLoading ? <Cargando /> : <Tabla filas={data} onFila={puede('facturar') ? setEditar : undefined} columnas={[
        { clave: 'codigo', titulo: 'Código', render: (c) => <span className="font-mono text-xs">{c.codigo}</span> },
        { clave: 'descripcion', titulo: 'Descripción' },
        { clave: 'dep', titulo: 'Dep.', oculta: 'sm', render: (c) => c.departamento_codigo ?? '—' },
        { clave: 'precio', titulo: 'Precio', className: 'text-right', render: (c) => fEur(c.precio) },
        { clave: 'iva', titulo: 'IVA', className: 'text-right', render: (c) => `${Number(c.iva_pct)} %` },
        { clave: 'ret', titulo: '', oculta: 'md', render: (c) => <span className="flex gap-1">{c.aplica_retencion && <Insignia className="bg-sky-100 text-sky-800">retención</Insignia>}{c.es_suplido && <Insignia className="bg-slate-100 text-slate-600">suplido</Insignia>}{!c.activo && <Insignia className="bg-red-50 text-red-700">inactivo</Insignia>}</span> },
        { clave: 'acc', titulo: '', render: (c) => puede('facturar') && <Boton tam="sm" variante="fantasma" onClick={(e) => { e.stopPropagation(); void borrar(c); }}>✕</Boton> },
      ]} />}
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? `Concepto ${editar.codigo}` : 'Nuevo concepto'}
        inicial={editar ? { ...editar, precio: Number(editar.precio), iva_pct: Number(editar.iva_pct) } : { iva_pct: 21, aplica_retencion: true, activo: true }}
        campos={[
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 1 }, { nombre: 'descripcion', etiqueta: 'Descripción', requerido: true, ancho: 2 },
          { nombre: 'precio', etiqueta: 'Precio (€)', tipo: 'number', paso: '0.01', requerido: true, ancho: 1 },
          { nombre: 'iva_pct', etiqueta: 'IVA', tipo: 'select', requerido: true, ancho: 1, opciones: [[21, '21 %'], [10, '10 %'], [4, '4 %'], [0, '0 %']] },
          { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento', ancho: 1, vacio: 'Todos' },
          { nombre: 'aplica_retencion', etiqueta: 'Sujeto a retención IRPF', tipo: 'checkbox', ancho: 1 },
          { nombre: 'es_suplido', etiqueta: 'Suplido (sin IVA)', tipo: 'checkbox', ancho: 1 },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox', ancho: 1 },
        ]}
        onGuardar={async (v) => {
          const d = { codigo: v.codigo, descripcion: v.descripcion, precio: v.precio, iva_pct: v.es_suplido ? 0 : v.iva_pct, aplica_retencion: !!v.aplica_retencion, es_suplido: !!v.es_suplido, departamento_id: v.departamento_id, activo: !!v.activo };
          if (editar) await api.put(`/maestros/conceptos/${editar.id}`, d); else await api.post('/maestros/conceptos', d);
          aviso.ok('Concepto guardado'); void qc.invalidateQueries();
        }} />
    </Tarjeta>
  );
}

export default function Facturacion() {
  const [sp, setSp] = useSearchParams();
  const pestana = sp.get('pestana') ?? 'resumen';
  return (
    <div>
      <Cabecera titulo="Facturación y control económico" subtitulo="Presupuestos, facturas, cobros, impagos, gastos e informes de ingresos" />
      <Pestanas activa={pestana} onCambio={(p) => setSp({ pestana: p }, { replace: true })} pestanas={[
        { id: 'resumen', titulo: 'Resumen' }, { id: 'facturas', titulo: 'Facturas' }, { id: 'presupuestos', titulo: 'Presupuestos' }, { id: 'gastos', titulo: 'Gastos' }, { id: 'conceptos', titulo: 'Conceptos' },
      ]} />
      {pestana === 'resumen' && <Resumen />}
      {pestana === 'facturas' && <Facturas />}
      {pestana === 'presupuestos' && <Presupuestos />}
      {pestana === 'gastos' && <Gastos />}
      {pestana === 'conceptos' && <Conceptos />}
      <p className="mt-4 flex items-start gap-1 text-xs text-slate-500"><FileText className="mt-0.5 size-3.5 shrink-0" />Las facturas cumplen el contenido del art. 6 RD 1619/2012 y se numeran correlativamente al emitirse. Cada registro guarda una huella SHA-256 encadenada como preparación para VERI*FACTU; la remisión a la AEAT requiere integrar un sistema informático de facturación certificado (RD 1007/2023).</p>
    </div>
  );
}
