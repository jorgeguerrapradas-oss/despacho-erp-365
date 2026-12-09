import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Boton, Cabecera, Tarjeta } from '../components/ui';
import { ModalExpediente, TablaExpedientes } from '../components/expedientes';
import { FiltrosExpedientes, useFiltrosUrl } from '../components/FiltrosExpedientes';

export default function Expedientes() {
  const { puede } = useAuth();
  const [nuevo, setNuevo] = useState(false);
  const { filtros, set, limpiar, activos } = useFiltrosUrl();
  return (
    <div>
      <Cabecera titulo="Expedientes" subtitulo="Todos los asuntos del despacho, de todos los departamentos a los que tiene acceso"
        acciones={puede('escribir') && <Boton icono={<Plus className="size-4" />} onClick={() => setNuevo(true)}>Nuevo expediente</Boton>} />
      <Tarjeta>
        <FiltrosExpedientes f={filtros} set={set} limpiar={limpiar} activos={activos} />
        <TablaExpedientes filtros={filtros} />
      </Tarjeta>
      <ModalExpediente abierto={nuevo} onCerrar={() => setNuevo(false)} />
    </div>
  );
}
