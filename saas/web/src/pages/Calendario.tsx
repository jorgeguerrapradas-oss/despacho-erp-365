import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { TIPOS_VENCIMIENTO } from '../lib/formato';
import { Boton, Cabecera, Select, Tarjeta } from '../components/ui';
import { SelectorDepartamento } from '../components/selectores';
import { CalendarioMes } from '../components/CalendarioMes';
import { ModalVencimiento, ListaVencimientos } from '../components/vencimientos';
import { ModalTarea } from '../components/tareas';

export default function Calendario() {
  const { puede } = useAuth();
  const [dep, setDep] = useState<number | null>(null);
  const [tipo, setTipo] = useState('');
  const [mios, setMios] = useState(false);
  const [ocultar, setOcultar] = useState(false);
  const [vista, setVista] = useState<'mes' | 'lista'>('mes');
  const [evento, setEvento] = useState<any>(undefined);
  const [tarea, setTarea] = useState<number | null>(null);
  const filtros = { departamento_id: dep, tipo, mios: mios ? 'true' : '', ocultar_completados: ocultar ? 'true' : '' };
  const abrir = (e: any) => { if (e.origen_evento === 'tarea') setTarea(e.id); else setEvento(e); };
  return (
    <div>
      <Cabecera titulo="Calendario y vencimientos" subtitulo="Vencimientos fiscales y laborales, fin de contratos, plazos administrativos y de subsanación, ITV, citas y tareas"
        acciones={puede('escribir') && <Boton icono={<Plus className="size-4" />} onClick={() => setEvento(null)}>Nuevo vencimiento o cita</Boton>} />
      <Tarjeta>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <div className="w-52"><SelectorDepartamento valor={dep} onCambio={setDep} /></div>
          <Select className="w-52" value={tipo} onChange={(e) => setTipo(e.target.value)} vacio="Todos los tipos" opciones={Object.entries(TIPOS_VENCIMIENTO).map(([k, v]) => [k, v.t])} />
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-marca-700" checked={mios} onChange={(e) => setMios(e.target.checked)} />Solo los míos</label>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-marca-700" checked={ocultar} onChange={(e) => setOcultar(e.target.checked)} />Ocultar completados</label>
          <div className="ml-auto flex rounded-lg border border-slate-300 p-0.5 text-sm">
            {(['mes', 'lista'] as const).map((v) => <button key={v} onClick={() => setVista(v)} className={`rounded-md px-3 py-1 ${vista === v ? 'bg-marca-700 text-white' : 'text-slate-600'}`}>{v === 'mes' ? 'Mes' : 'Listado'}</button>)}
          </div>
        </div>
        {vista === 'mes'
          ? <div className="p-3"><CalendarioMes filtros={filtros} onEvento={abrir} onDia={puede('escribir') ? (fecha) => setEvento({ nuevo: true, fecha }) : undefined} /></div>
          : <ListaVencimientos filtros={{ ...filtros, ocultar_completados: ocultar ? 'true' : '' }} />}
      </Tarjeta>
      <p className="mt-3 text-xs text-slate-500">Cada vencimiento admite avisos a 30, 15, 7, 3 y 1 día antes (y el mismo día) para uno o varios empleados. Los vencimientos marcados como críticos se destacan en el panel de control. Haga clic en un día para crear una cita.</p>
      <ModalVencimiento abierto={evento !== undefined} onCerrar={() => setEvento(undefined)} evento={evento && !evento.nuevo ? evento : undefined} inicial={evento?.nuevo ? { fecha: evento.fecha, departamento_id: dep } : { departamento_id: dep }} />
      <ModalTarea abierto={tarea !== null} id={tarea} onCerrar={() => setTarea(null)} />
    </div>
  );
}
