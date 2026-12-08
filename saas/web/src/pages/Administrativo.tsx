import { Landmark } from 'lucide-react';
import { fFecha } from '../lib/formato';
import { Campo, Select, Tarjeta } from '../components/ui';
import { PaginaDepartamento } from '../components/departamento';
import { ListaVencimientos } from '../components/vencimientos';

const ADMINISTRACIONES: [string, string][] = [['Estatal', 'Estatal'], ['Autonómica', 'Autonómica'], ['Local', 'Local'], ['Seguridad Social / SEPE', 'Seguridad Social / SEPE'], ['Unión Europea', 'Unión Europea']];

export default function Administrativo() {
  return (
    <PaginaDepartamento codigo="ADM" subtitulo="Solicitudes, licencias, subvenciones, extranjería, recursos y trámites ante administraciones municipales, autonómicas y estatales"
      ocultar={['honorarios', 'fecha_apertura']}
      filtrosExtra={(f, set) => <Campo etiqueta="Administración"><Select value={f.administracion ?? ''} onChange={(e) => set('administracion', e.target.value)} vacio="Todas" opciones={ADMINISTRACIONES} /></Campo>}
      columnasExtra={[
        { clave: 'organismo', titulo: 'Organismo / registro', oculta: 'lg', render: (e) => (
          <div className="max-w-[220px] text-xs">{e.administracion && <span className="flex items-center gap-1 font-medium"><Landmark className="size-3" />{e.administracion}</span>}
            <span className="text-slate-600">{e.organismo}</span>{e.numero_registro && <div className="font-mono text-[11px] text-slate-500">{e.numero_registro}</div>}</div>) },
        { clave: 'presentacion', titulo: 'Presentación', oculta: 'md', render: (e) => <span className="text-xs">{fFecha(e.fecha_presentacion) || '—'}{e.plazo_resolucion_dias && <div className="text-slate-500">Resolver en {e.plazo_resolucion_dias} d</div>}</span> },
      ]}
      pestanas={[
        { id: 'plazos', titulo: 'Plazos administrativos', contenido: (dep) => (
          <Tarjeta>
            <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">Cómputo por días hábiles: se excluyen sábados, domingos y festivos; si el último día es inhábil, el plazo se prorroga al primer día hábil siguiente (art. 30 Ley 39/2015). Plazo general de subsanación: 10 días (art. 68.1 Ley 39/2015).</p>
            <ListaVencimientos filtros={{ departamento_id: dep.id, ocultar_completados: 'true' }} inicial={{ departamento_id: dep.id, tipo: 'administrativo' }} />
          </Tarjeta>) },
      ]} />
  );
}
