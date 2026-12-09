import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, HeartPulse, Search, Users, Building2 } from 'lucide-react';
import { api } from '../lib/api';
import { Input, Kpi, Select, Tarjeta } from '../components/ui';
import { PaginaDepartamento } from '../components/departamento';
import { ESTADOS_TRABAJADOR, TablaTrabajadores } from '../components/laboral';
import { SelectorCliente } from '../components/selectores';

function Trabajadores({ finContrato }: { finContrato?: boolean }) {
  const [f, setF] = useState<Record<string, any>>(finContrato ? { fin_contrato_dias: 60 } : {});
  return (
    <Tarjeta>
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input className="pl-8" placeholder="Nombre, DNI o empresa…" value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
        <SelectorCliente valor={f.empresa_id} onCambio={(v) => setF({ ...f, empresa_id: v })} soloEmpresas />
        <Select value={f.estado ?? ''} onChange={(e) => setF({ ...f, estado: e.target.value })} vacio="Todas las situaciones" opciones={Object.entries(ESTADOS_TRABAJADOR).map(([k, v]) => [k, v.t])} />
        <Select value={f.fin_contrato_dias ?? ''} onChange={(e) => setF({ ...f, fin_contrato_dias: e.target.value })} vacio="Cualquier fin de contrato" opciones={[[15, 'Fin de contrato en 15 días'], [30, 'En 30 días'], [60, 'En 60 días'], [90, 'En 90 días']]} />
      </div>
      {finContrato && <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">Contratos temporales de duración superior a un año: preaviso de 15 días a la finalización (art. 49.1.c ET). El sistema genera un vencimiento con esa antelación.</p>}
      <TablaTrabajadores filtros={f} />
    </Tarjeta>
  );
}

export default function Laboral() {
  const { data: r } = useQuery({ queryKey: ['laboral-resumen'], queryFn: () => api.get<any>('/laboral/resumen') });
  return (
    <PaginaDepartamento codigo="LAB" subtitulo="Altas, bajas, contratos, nóminas, seguros sociales, IT, despidos, Sistema RED e inspecciones"
      kpis={() => r && <>
        <Kpi titulo="Trabajadores en alta" valor={r.trabajadores_activos} icono={<Users className="size-5" />} color="#2563eb" />
        <Kpi titulo="Empresas con plantilla" valor={r.empresas_con_plantilla} icono={<Building2 className="size-5" />} color="#2563eb" />
        <Kpi titulo="En incapacidad temporal" valor={r.en_it} icono={<HeartPulse className="size-5" />} color="#ea580c" />
        <Kpi titulo="Contratos que vencen (30 d)" valor={r.contratos_vencen_30} icono={<CalendarClock className="size-5" />} color="#d97706" />
        <Kpi titulo="Contratos vencidos sin baja" valor={r.contratos_vencidos} icono={<AlertTriangle className="size-5" />} color="#dc2626" />
      </>}
      columnasExtra={[{ clave: 'trabajador', titulo: 'Trabajador', oculta: 'lg', render: (e) => <span className="text-xs">{e.trabajador ?? '—'}</span> }]}
      pestanas={[
        { id: 'trabajadores', titulo: 'Trabajadores', contenido: () => <Trabajadores /> },
        { id: 'contratos', titulo: 'Contratos que vencen', contenido: () => <Trabajadores finContrato /> },
      ]} />
  );
}
