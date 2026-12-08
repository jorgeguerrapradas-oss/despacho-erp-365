import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Ban, CheckCircle2, Clock, FileWarning, FolderOpen, Hourglass, ListTodo, Receipt, Users } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_EXPEDIENTE, TIPOS_VENCIMIENTO, fEur, fFecha, fFechaHora } from '../lib/formato';
import { Cabecera, Cargando, Dep, ErrorCaja, Kpi, Tarjeta, Vacio, cx } from '../components/ui';
import { SelectorDepartamento } from '../components/selectores';
import { CalendarioMes } from '../components/CalendarioMes';

const COLORES_ESTADO: Record<string, string> = { nuevo: '#0ea5e9', en_preparacion: '#6366f1', pendiente_documentacion: '#f59e0b', presentado: '#8b5cf6', en_tramitacion: '#3b82f6',
  subsanacion: '#f97316', resuelto: '#14b8a6', finalizado: '#10b981', bloqueado: '#ef4444' };
const mesCorto = (m: string) => { const [y, mm] = m.split('-'); return `${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(mm) - 1]} ${y.slice(2)}`; };
const eurTooltip = (v: any) => fEur(v);

export default function Dashboard() {
  const { usuario, puede } = useAuth();
  const [dep, setDep] = useState<number | null>(null);
  const nav = useNavigate();
  const { data: d, isLoading, error } = useQuery({ queryKey: ['dashboard', dep], queryFn: () => api.get<any>(`/dashboard${qs({ departamento_id: dep })}`), refetchInterval: 120_000 });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const k = d.kpis;
  const depQ = dep ? `&departamento_id=${dep}` : '';
  return (
    <div className="space-y-5">
      <Cabecera titulo={`Hola, ${usuario?.nombre.split(' ')[0]}`} subtitulo={`Resumen del despacho a ${fFecha(new Date().toISOString())}`}
        acciones={<div className="w-56"><SelectorDepartamento valor={dep} onCambio={setDep} /></div>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi titulo="Clientes activos" valor={k.clientes_activos} detalle={`${k.clientes_nuevos_mes} nuevos este mes`} icono={<Users className="size-5" />} onClick={() => nav('/clientes?estado=activo')} />
        <Kpi titulo="Expedientes abiertos" valor={k.expedientes_abiertos} icono={<FolderOpen className="size-5" />} color="#2563eb" onClick={() => nav(`/expedientes?situacion=abiertos${depQ}`)} />
        <Kpi titulo="Pendientes" valor={k.expedientes_pendientes} detalle="nuevos, sin documentación o en subsanación" icono={<Hourglass className="size-5" />} color="#d97706"
          onClick={() => nav(`/expedientes?estado=nuevo,pendiente_documentacion,subsanacion${depQ}`)} />
        <Kpi titulo="Finalizados (año)" valor={k.expedientes_finalizados} icono={<CheckCircle2 className="size-5" />} color="#059669" onClick={() => nav(`/expedientes?estado=finalizado,resuelto${depQ}`)} />
        <Kpi titulo="Bloqueados" valor={k.expedientes_bloqueados} icono={<Ban className="size-5" />} color="#dc2626" onClick={() => nav(`/expedientes?estado=bloqueado${depQ}`)} />
        <Kpi titulo="Fuera de plazo" valor={k.expedientes_fuera_plazo} icono={<AlertTriangle className="size-5" />} color="#b91c1c" onClick={() => nav(`/expedientes?situacion=fuera_plazo${depQ}`)} />
        <Kpi titulo="Trámites que vencen en 7 días" valor={k.tramites_proximos} icono={<Clock className="size-5" />} color="#ea580c" onClick={() => nav(`/expedientes?situacion=proximos${depQ}`)} />
        <Kpi titulo="Tareas pendientes" valor={k.tareas_pendientes} detalle={`${k.mis_tareas} asignadas a mí`} icono={<ListTodo className="size-5" />} color="#475569" onClick={() => nav('/tareas')} />
        <Kpi titulo="Documentación pendiente" valor={k.documentacion_pendiente} detalle={`${k.documentos_caducados} documentos caducados`} icono={<FileWarning className="size-5" />} color="#7c3aed" onClick={() => nav('/documentos?pestana=pendientes')} />
        {puede('ver_facturacion') && <Kpi titulo="Facturas pendientes de cobro" valor={fEur(k.importe_pendiente)} detalle={`${k.facturas_pendientes} facturas · ${k.facturas_impagadas} impagadas`} icono={<Receipt className="size-5" />} color="#0f766e" onClick={() => nav('/facturacion?pestana=facturas&pendientes=true')} />}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Tarjeta titulo={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-red-600" />Vencimientos críticos y próximos (15 días)</span>} className="xl:col-span-1"
          acciones={<Link to="/calendario" className="text-xs text-marca-600 hover:underline">Ver calendario</Link>}>
          <div className="scroll-fino max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {!d.vencimientos.length && <Vacio texto="No hay vencimientos en los próximos 15 días" />}
            {d.vencimientos.map((v: any) => (
              <button key={v.id} onClick={() => nav(v.expediente_id ? `/expedientes/${v.expediente_id}` : '/calendario')}
                className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50', (v.dias < 0 || v.critico) && 'bg-red-50/60')}>
                <span className={cx('flex w-14 shrink-0 flex-col items-center rounded-lg py-1 text-xs font-bold', v.dias < 0 ? 'bg-red-600 text-white' : v.dias <= 3 ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-700')}>
                  {v.dias < 0 ? `${-v.dias} d` : v.dias === 0 ? 'HOY' : `${v.dias} d`}<span className="text-[10px] font-normal">{v.dias < 0 ? 'vencido' : fFecha(v.fecha).slice(0, 5)}</span>
                </span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{v.titulo}</span>
                  <span className="flex items-center gap-1.5 text-xs text-slate-500"><Dep codigo={v.departamento_codigo} color={v.departamento_color} />{TIPOS_VENCIMIENTO[v.tipo]?.t}{v.critico && <b className="text-red-600">· crítico</b>}</span></span>
              </button>
            ))}
          </div>
        </Tarjeta>
        <Tarjeta titulo="Expedientes por departamento" className="xl:col-span-1">
          <div className="h-72 p-2">
            <ResponsiveContainer>
              <BarChart data={d.por_departamento} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="codigo" fontSize={12} /><YAxis fontSize={12} allowDecimals={false} /><Tooltip />
                <Legend />
                <Bar dataKey="abiertos" name="Abiertos" radius={[4, 4, 0, 0]}>{d.por_departamento.map((x: any) => <Cell key={x.id} fill={x.color} />)}</Bar>
                <Bar dataKey="total" name="Total" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tarjeta>
        <Tarjeta titulo="Expedientes por estado" className="xl:col-span-1">
          <div className="h-72 p-2">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={d.por_estado.map((x: any) => ({ ...x, nombre: ESTADOS_EXPEDIENTE[x.estado]?.t ?? x.estado }))} dataKey="total" nameKey="nombre" innerRadius={55} outerRadius={90} paddingAngle={2}
                  onClick={(x: any) => nav(`/expedientes?estado=${x.estado}${depQ}`)}>
                  {d.por_estado.map((x: any) => <Cell key={x.estado} fill={COLORES_ESTADO[x.estado] ?? '#94a3b8'} className="cursor-pointer" />)}
                </Pie>
                <Tooltip /><Legend layout="vertical" align="right" verticalAlign="middle" wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Tarjeta>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Tarjeta titulo="Evolución mensual de expedientes y clientes nuevos">
          <div className="h-72 p-2">
            <ResponsiveContainer>
              <LineChart data={d.evolucion} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" tickFormatter={mesCorto} fontSize={11} /><YAxis fontSize={11} allowDecimals={false} />
                <Tooltip labelFormatter={(m: any) => mesCorto(String(m))} /><Legend />
                <Line type="monotone" dataKey="abiertos" name="Abiertos" stroke="#2563eb" strokeWidth={2} />
                <Line type="monotone" dataKey="cerrados" name="Cerrados" stroke="#10b981" strokeWidth={2} />
                <Line type="monotone" dataKey="clientes_nuevos" name="Clientes nuevos" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Tarjeta>
        {puede('ver_facturacion') ? (
          <Tarjeta titulo="Ingresos y facturación (base imponible y cobros)">
            <div className="h-72 p-2">
              <ResponsiveContainer>
                <BarChart data={d.ingresos} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="mes" tickFormatter={mesCorto} fontSize={11} />
                  <YAxis fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} /><Tooltip formatter={eurTooltip} labelFormatter={(m: any) => mesCorto(String(m))} /><Legend />
                  <Bar dataKey="facturado" name="Facturado" fill="#1e3a5f" radius={[4, 4, 0, 0]} /><Bar dataKey="cobrado" name="Cobrado" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Tarjeta>
        ) : <div />}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Tarjeta titulo="Calendario general" className="xl:col-span-2" acciones={<Link to="/calendario" className="text-xs text-marca-600 hover:underline">Abrir calendario completo</Link>}>
          <div className="p-3"><CalendarioMes compacto filtros={{ departamento_id: dep, ocultar_completados: 'true' }}
            onEvento={(e) => nav(e.expediente_id ? `/expedientes/${e.expediente_id}` : e.origen_evento === 'tarea' ? '/tareas' : '/calendario')} /></div>
        </Tarjeta>
        <div className="space-y-5">
          <Tarjeta titulo="Carga de trabajo por empleado">
            <div className="h-64 p-2">
              <ResponsiveContainer>
                <BarChart data={d.carga} layout="vertical" margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="nombre" width={110} fontSize={10} tickFormatter={(n: string) => n.split(' ').slice(0, 2).join(' ')} /><Tooltip /><Legend />
                  <Bar dataKey="expedientes" name="Expedientes abiertos" stackId="a" fill="#2563eb" /><Bar dataKey="tareas" name="Tareas pendientes" stackId="a" fill="#94a3b8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Tarjeta>
          <Tarjeta titulo="Actividad reciente del despacho">
            <ul className="scroll-fino max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {d.actividad.map((a: any) => (
                <li key={a.id} className="px-4 py-2 text-sm">
                  <button className="text-left hover:underline" onClick={() => nav(a.expediente_id ? `/expedientes/${a.expediente_id}` : `/clientes/${a.cliente_id}`)}>{a.descripcion}</button>
                  <p className="text-xs text-slate-500">{fFechaHora(a.fecha)} · {a.usuario ?? 'Automatización'}{a.expediente_numero ? ` · ${a.expediente_numero}` : ''}{a.cliente ? ` · ${a.cliente}` : ''}</p>
                </li>
              ))}
            </ul>
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}
