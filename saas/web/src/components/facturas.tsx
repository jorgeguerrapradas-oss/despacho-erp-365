import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { ESTADOS_FACTURA, fEur, fFecha } from '../lib/formato';
import { Cargando, Dep, Mapa, Paginador, Tabla } from './ui';

export function TablaFacturas({ filtros, ocultarCliente }: { filtros: Record<string, any>; ocultarCliente?: boolean }) {
  const nav = useNavigate();
  const [pagina, setPagina] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['facturas', filtros, pagina], queryFn: () => api.get<any>(`/facturacion/facturas${qs({ ...filtros, pagina, por_pagina: 25 })}`) });
  if (isLoading) return <Cargando />;
  return (
    <>
      {data.totales && <div className="flex flex-wrap gap-4 border-b border-slate-100 px-4 py-2 text-xs text-slate-600">
        <span>Base: <b>{fEur(data.totales.base)}</b></span><span>IVA: <b>{fEur(data.totales.iva)}</b></span><span>Total: <b>{fEur(data.totales.total)}</b></span>
        <span className="text-red-700">Pendiente de cobro: <b>{fEur(data.totales.pendiente)}</b></span></div>}
      <Tabla filas={data.datos} onFila={(f) => nav(`/facturacion/facturas/${f.id}`)} vacio="No hay facturas" columnas={[
        { clave: 'numero', titulo: 'Número', render: (f) => <span className="font-mono text-xs font-semibold">{f.numero_completo ?? <i className="text-slate-400">Borrador</i>}</span> },
        { clave: 'fecha', titulo: 'Fecha', render: (f) => fFecha(f.fecha_emision) || '—' },
        ...(ocultarCliente ? [] : [{ clave: 'cliente', titulo: 'Cliente', render: (f: any) => <span className="text-sm">{f.cliente}</span> }]),
        { clave: 'dep', titulo: 'Dep.', oculta: 'md', render: (f) => <><Dep codigo={f.departamento_codigo} color={f.departamento_color} /> <span className="text-xs text-slate-500">{f.expediente_numero}</span></> },
        { clave: 'total', titulo: 'Total', className: 'text-right', render: (f) => <b>{fEur(f.total)}</b> },
        { clave: 'pendiente', titulo: 'Pendiente', oculta: 'sm', className: 'text-right', render: (f) => ['emitida', 'cobro_parcial', 'impagada'].includes(f.estado) ? <span className="text-red-700">{fEur(f.pendiente)}</span> : '—' },
        { clave: 'vencimiento', titulo: 'Vencimiento', oculta: 'lg', render: (f) => fFecha(f.fecha_vencimiento) },
        { clave: 'estado', titulo: 'Estado', render: (f) => <Mapa mapa={ESTADOS_FACTURA} valor={f.estado} /> },
      ]} />
      <Paginador pagina={pagina} total={data.total} porPagina={25} onPagina={setPagina} />
    </>
  );
}
