import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { api, descargar, qs } from '../lib/api';
import { fEur, fFecha, fNum } from '../lib/formato';
import { Boton, Cabecera, Campo, Cargando, ErrorCaja, Input, Tabla, Tarjeta, cx, useAviso } from '../components/ui';
import { SelectorDepartamento } from '../components/selectores';

const COLORES = ['#1e3a5f', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0ea5e9'];
const fmt = (tipo: string | undefined, v: any) => v === null || v === undefined ? '—' : tipo === 'eur' ? fEur(v) : tipo === 'fecha' ? fFecha(v) : tipo === 'num' ? fNum(v) : tipo === 'dec' ? fNum(v, 1) : String(v);
const ANIO = new Date().getFullYear();

export default function Informes() {
  const aviso = useAviso();
  const [sel, setSel] = useState('expedientes_departamento');
  const [p, setP] = useState<Record<string, any>>({ desde: `${ANIO}-01-01`, hasta: `${ANIO}-12-31`, departamento_id: null });
  const { data: lista = [] } = useQuery({ queryKey: ['informes'], queryFn: () => api.get<any[]>('/informes') });
  const { data: inf, isLoading, error } = useQuery({ queryKey: ['informe', sel, p], queryFn: () => api.get<any>(`/informes/${sel}${qs(p)}`) });
  const exportar = (formato: 'xlsx' | 'pdf') => descargar(`/informes/${sel}/exportar${qs({ ...p, formato })}`).catch(aviso.error);
  const datosGrafico = inf?.grafico ? inf.filas.slice(0, 25).map((f: any) => ({ ...f, ...Object.fromEntries(inf.grafico.y.map((k: string) => [k, Number(f[k])])) })) : [];
  return (
    <div>
      <Cabecera titulo="Informes y estadísticas" subtitulo="Consultas sobre expedientes, carga de trabajo, plazos y rentabilidad, exportables a Excel y PDF" />
      <div className="grid gap-4 lg:grid-cols-4">
        <Tarjeta className="lg:col-span-1" titulo="Informes disponibles">
          <ul className="p-1">{lista.map((i) => (
            <li key={i.id}><button onClick={() => setSel(i.id)} className={cx('w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50', sel === i.id && 'bg-marca-50 font-semibold text-marca-800')}>
              {i.titulo}<span className="block text-xs font-normal text-slate-500">{i.descripcion}</span></button></li>))}</ul>
        </Tarjeta>
        <div className="space-y-4 lg:col-span-3">
          <Tarjeta>
            <div className="flex flex-wrap items-end gap-3 p-3">
              <Campo etiqueta="Desde"><Input type="date" value={p.desde} onChange={(e) => setP({ ...p, desde: e.target.value })} /></Campo>
              <Campo etiqueta="Hasta"><Input type="date" value={p.hasta} onChange={(e) => setP({ ...p, hasta: e.target.value })} /></Campo>
              <Campo etiqueta="Departamento" className="w-56"><SelectorDepartamento valor={p.departamento_id} onCambio={(v) => setP({ ...p, departamento_id: v })} /></Campo>
              <div className="ml-auto flex gap-2">
                <Boton variante="secundario" icono={<FileSpreadsheet className="size-4 text-emerald-700" />} onClick={() => exportar('xlsx')}>Excel</Boton>
                <Boton variante="secundario" icono={<FileText className="size-4 text-red-700" />} onClick={() => exportar('pdf')}>PDF</Boton>
              </div>
            </div>
          </Tarjeta>
          {isLoading ? <Cargando /> : error ? <ErrorCaja error={error} /> : <>
            <Tarjeta titulo={inf.titulo} acciones={<span className="text-xs text-slate-500">{fFecha(inf.desde)} – {fFecha(inf.hasta)} · {inf.filas.length} filas</span>}>
              {inf.grafico && inf.filas.length > 0 && (
                <div className="h-72 border-b border-slate-100 p-2"><ResponsiveContainer><BarChart data={datosGrafico}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey={inf.grafico.x} fontSize={11} interval={0} angle={datosGrafico.length > 6 ? -25 : 0} textAnchor={datosGrafico.length > 6 ? 'end' : 'middle'} height={datosGrafico.length > 6 ? 60 : 30} />
                  <YAxis fontSize={11} /><Tooltip /><Legend />
                  {inf.grafico.y.map((k: string, i: number) => <Bar key={k} dataKey={k} name={inf.columnas.find((c: any) => c.clave === k)?.titulo ?? k} fill={COLORES[i % COLORES.length]} radius={[3, 3, 0, 0]} />)}
                </BarChart></ResponsiveContainer></div>
              )}
              <Tabla filas={inf.filas} claveFila={(_, i) => i} vacio="Sin datos en el periodo" columnas={inf.columnas.map((c: any) => ({
                clave: c.clave, titulo: c.titulo, className: ['eur', 'num', 'dec'].includes(c.tipo) ? 'text-right' : '', render: (f: any) => fmt(c.tipo, f[c.clave]),
              }))} />
            </Tarjeta>
          </>}
        </div>
      </div>
    </div>
  );
}
