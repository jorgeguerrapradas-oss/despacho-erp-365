import { ArrowRightLeft, Bot, FileText, FolderPlus, MessageSquare, Pencil, Receipt, StickyNote, CheckSquare, ShieldCheck, Activity } from 'lucide-react';
import { fFechaHora } from '../lib/formato';
import { Vacio } from './ui';

const ICONO: Record<string, any> = { creacion: FolderPlus, cambio_estado: ArrowRightLeft, cambio: Pencil, documento: FileText, comunicacion: MessageSquare, tarea: CheckSquare,
  nota: StickyNote, factura: Receipt, automatizacion: Bot, rgpd: ShieldCheck, consentimiento: ShieldCheck };
const COLOR: Record<string, string> = { creacion: '#2563eb', cambio_estado: '#7c3aed', documento: '#0f766e', comunicacion: '#db2777', factura: '#059669', automatizacion: '#ea580c', tarea: '#475569', rgpd: '#b91c1c' };

export function Timeline({ eventos, mostrarExpediente }: { eventos: any[]; mostrarExpediente?: boolean }) {
  if (!eventos?.length) return <Vacio texto="Sin actuaciones registradas" />;
  return (
    <ol className="relative ml-3 border-l border-slate-200">
      {eventos.map((a) => {
        const I = ICONO[a.tipo] ?? Activity;
        const c = COLOR[a.tipo] ?? '#64748b';
        return (
          <li key={a.id} className="mb-4 ml-5">
            <span className="absolute -left-3 flex size-6 items-center justify-center rounded-full ring-4 ring-white" style={{ backgroundColor: c + '22', color: c }}><I className="size-3.5" /></span>
            <p className="text-sm text-slate-800">{a.descripcion}</p>
            {Array.isArray(a.datos) && a.datos.length > 0 && a.datos[0]?.campo && (
              <ul className="mt-1 space-y-0.5 text-xs text-slate-500">
                {a.datos.slice(0, 6).map((x: any) => <li key={x.campo}><b>{x.campo.replace(/_/g, ' ')}</b>: {String(x.de ?? '—')} → {String(x.a ?? '—')}</li>)}
              </ul>
            )}
            <p className="mt-0.5 text-xs text-slate-400">{fFechaHora(a.fecha)} · {a.usuario ?? 'Sistema'}{mostrarExpediente && a.expediente_numero ? ` · ${a.expediente_numero}` : ''}</p>
          </li>
        );
      })}
    </ol>
  );
}
