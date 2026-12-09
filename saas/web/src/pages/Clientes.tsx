import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDepartamentos } from '../lib/datos';
import { ESTADOS_CLIENTE, TIPOS_CLIENTE, fEur, fFecha } from '../lib/formato';
import { Boton, Cabecera, Cargando, Dep, ErrorCaja, Input, Mapa, Paginador, Select, Tabla, Tarjeta } from '../components/ui';
import { ModalCliente, PROVINCIAS } from '../components/clientes';

export default function Clientes() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { puede } = useAuth();
  const { data: deps = [] } = useDepartamentos();
  const [nuevo, setNuevo] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [orden, setOrden] = useState<{ campo: string; dir: 'asc' | 'desc' }>({ campo: 'nombre', dir: 'asc' });
  const f = Object.fromEntries(['q', 'tipo', 'estado', 'provincia', 'departamento_id'].map((k) => [k, sp.get(k) ?? '']));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); setPagina(1); };
  const { data, isLoading, error } = useQuery({
    queryKey: ['clientes', f, pagina, orden],
    queryFn: () => api.get<any>(`/clientes${qs({ ...f, pagina, por_pagina: 25, orden: orden.campo, dir: orden.dir })}`),
  });
  return (
    <div>
      <Cabecera titulo="Clientes" subtitulo="Ficha única de cliente con todos sus expedientes, documentos, facturas y comunicaciones"
        acciones={puede('escribir') && <Boton icono={<Plus className="size-4" />} onClick={() => setNuevo(true)}>Nuevo cliente</Boton>} />
      <Tarjeta>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" />
            <Input className="pl-8" placeholder="Nombre, NIF, código o correo…" value={f.q} onChange={(e) => set('q', e.target.value)} /></div>
          <Select value={f.tipo} onChange={(e) => set('tipo', e.target.value)} vacio="Todos los tipos" opciones={Object.entries(TIPOS_CLIENTE)} />
          <Select value={f.estado} onChange={(e) => set('estado', e.target.value)} vacio="Todos los estados" opciones={Object.entries(ESTADOS_CLIENTE).filter(([k]) => k !== 'bloqueado').map(([k, v]) => [k, v.t])} />
          <Select value={f.provincia} onChange={(e) => set('provincia', e.target.value)} vacio="Todas las provincias" opciones={PROVINCIAS.map((p) => [p, p])} />
          <Select value={f.departamento_id} onChange={(e) => set('departamento_id', e.target.value)} vacio="Cualquier departamento" opciones={deps.map((d) => [d.id, d.nombre])} />
        </div>
        {isLoading ? <Cargando /> : error ? <div className="p-4"><ErrorCaja error={error} /></div> : <>
          <Tabla filas={data.datos} onFila={(c) => nav(`/clientes/${c.id}`)} vacio="No hay clientes con estos filtros"
            orden={orden} onOrden={(c) => setOrden((o) => ({ campo: c, dir: o.campo === c && o.dir === 'asc' ? 'desc' : 'asc' }))}
            columnas={[
              { clave: 'codigo', titulo: 'Código', ordenable: true, render: (c) => <span className="font-mono text-xs font-semibold">{c.codigo}</span> },
              { clave: 'nombre', titulo: 'Cliente', ordenable: true, render: (c) => <div><div className="font-medium text-slate-900">{c.nombre}</div><div className="text-xs text-slate-500">{TIPOS_CLIENTE[c.tipo]} · {c.nif ?? 'sin NIF'}</div></div> },
              { clave: 'localidad', titulo: 'Localidad', oculta: 'lg', render: (c) => <span className="text-xs">{[c.localidad, c.provincia].filter(Boolean).join(', ')}</span> },
              { clave: 'contacto', titulo: 'Contacto', oculta: 'md', render: (c) => <span className="text-xs">{c.telefono}<br />{c.email}</span> },
              { clave: 'deps', titulo: 'Departamentos', oculta: 'sm', render: (c) => <div className="flex flex-wrap gap-1">{(c.departamentos ?? []).map((cod: string) => <Dep key={cod} codigo={cod} color={deps.find((d) => d.codigo === cod)?.color} />)}</div> },
              { clave: 'abiertos', titulo: 'Exp. abiertos', className: 'text-center', render: (c) => c.expedientes_abiertos },
              { clave: 'pendiente', titulo: 'Pte. cobro', oculta: 'lg', className: 'text-right', render: (c) => Number(c.pendiente_cobro) > 0 ? <span className="text-red-700">{fEur(c.pendiente_cobro)}</span> : '—' },
              { clave: 'fecha_alta', titulo: 'Alta', ordenable: true, oculta: 'lg', render: (c) => fFecha(c.fecha_alta) },
              { clave: 'estado', titulo: 'Estado', ordenable: true, render: (c) => <Mapa mapa={ESTADOS_CLIENTE} valor={c.estado} /> },
            ]} />
          <Paginador pagina={pagina} total={data.total} porPagina={25} onPagina={setPagina} />
        </>}
      </Tarjeta>
      <ModalCliente abierto={nuevo} onCerrar={() => setNuevo(false)} />
    </div>
  );
}
