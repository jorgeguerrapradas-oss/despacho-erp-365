import { useState } from 'react';
import { Search } from 'lucide-react';
import { TIPOS_COMUNICACION } from '../lib/formato';
import { Cabecera, Input, Select, Tarjeta } from '../components/ui';
import { SelectorCliente } from '../components/selectores';
import { PanelComunicaciones } from '../components/comunicaciones';

export default function Comunicaciones() {
  const [f, setF] = useState<Record<string, any>>({});
  return (
    <div>
      <Cabecera titulo="Comunicaciones con clientes" subtitulo="Historial de llamadas, correos, reuniones, mensajes, solicitudes de documentación, avisos y notificaciones" />
      <Tarjeta>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2"><Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input className="pl-8" placeholder="Asunto, contenido o cliente…" value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <div className="lg:col-span-2"><SelectorCliente valor={f.cliente_id} onCambio={(v) => setF({ ...f, cliente_id: v })} /></div>
          <Select value={f.tipo ?? ''} onChange={(e) => setF({ ...f, tipo: e.target.value })} vacio="Todos los tipos" opciones={Object.entries(TIPOS_COMUNICACION)} />
          <Select value={f.direccion ?? ''} onChange={(e) => setF({ ...f, direccion: e.target.value })} vacio="Entrantes y salientes" opciones={[['entrante', 'Entrantes'], ['saliente', 'Salientes'], ['interna', 'Internas']]} />
          <Input type="date" value={f.desde ?? ''} onChange={(e) => setF({ ...f, desde: e.target.value })} title="Desde" />
          <Input type="date" value={f.hasta ?? ''} onChange={(e) => setF({ ...f, hasta: e.target.value })} title="Hasta" />
        </div>
        <PanelComunicaciones filtros={f} contexto={{}} />
      </Tarjeta>
      <p className="mt-3 text-xs text-slate-500">La integración con correo electrónico (Microsoft 365) y WhatsApp Business no está activada: las comunicaciones se registran manualmente. Para canales como WhatsApp, registre antes el consentimiento del cliente en su ficha (art. 6.1.a RGPD; art. 21 LSSI para comunicaciones comerciales).</p>
    </div>
  );
}
