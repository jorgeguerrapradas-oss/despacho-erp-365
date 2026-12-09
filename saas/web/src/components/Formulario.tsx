import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { Boton, Campo, ErrorCaja, Input, Modal, Select, Textarea, cx, useAviso } from './ui';
import { SelectorCliente, SelectorDepartamento, SelectorExpediente, SelectorTipoTramite, SelectorTrabajador, SelectorUsuario, SelectorUsuarios, SelectorVehiculo } from './selectores';

export type TipoCampo = 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'date' | 'datetime' | 'time' | 'number' | 'checkbox' | 'cliente' | 'usuario' | 'usuarios'
  | 'expediente' | 'tipo_tramite' | 'vehiculo' | 'trabajador' | 'departamento' | 'seccion';
export interface DefCampo {
  nombre: string; etiqueta: string; tipo?: TipoCampo; opciones?: [string | number, string][]; requerido?: boolean; ancho?: 1 | 2 | 3; ayuda?: ReactNode;
  placeholder?: string; visible?: (v: Record<string, any>) => boolean; disabled?: boolean; paso?: string; vacio?: string;
  onCambio?: (valor: any, v: Record<string, any>, set: (k: string, val: any) => void, extra?: any) => void;
}

export function CamposFormulario({ campos, valores, set, errores }: { campos: DefCampo[]; valores: Record<string, any>; set: (k: string, v: any, extra?: any) => void; errores: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-6">
      {campos.filter((c) => !c.visible || c.visible(valores)).map((c) => {
        const span = c.ancho === 3 ? 'sm:col-span-6' : c.ancho === 1 ? 'sm:col-span-2' : 'sm:col-span-3';
        if (c.tipo === 'seccion') return <h4 key={c.nombre} className="mt-2 border-b border-slate-100 pb-1 text-xs font-semibold uppercase tracking-wide text-marca-700 sm:col-span-6">{c.etiqueta}</h4>;
        const v = valores[c.nombre];
        const cambio = (val: any, extra?: any) => set(c.nombre, val, extra);
        let control: ReactNode;
        switch (c.tipo) {
          case 'textarea': control = <Textarea value={v ?? ''} onChange={(e) => cambio(e.target.value)} placeholder={c.placeholder} disabled={c.disabled} />; break;
          case 'select': control = <Select value={v ?? ''} onChange={(e) => cambio(e.target.value)} opciones={c.opciones ?? []} vacio={c.requerido ? undefined : (c.vacio ?? '—')} disabled={c.disabled} />; break;
          case 'checkbox': control = <span className="flex h-9 items-center"><input type="checkbox" className="size-4 accent-marca-700" checked={!!v} onChange={(e) => cambio(e.target.checked)} disabled={c.disabled} /></span>; break;
          case 'cliente': control = <SelectorCliente valor={v} onCambio={cambio} disabled={c.disabled} />; break;
          case 'expediente': control = <SelectorExpediente valor={v} onCambio={cambio} clienteId={valores.cliente_id} disabled={c.disabled} />; break;
          case 'vehiculo': control = <SelectorVehiculo valor={v} onCambio={cambio} disabled={c.disabled} />; break;
          case 'trabajador': control = <SelectorTrabajador valor={v} onCambio={cambio} empresaId={valores.cliente_id} disabled={c.disabled} />; break;
          case 'usuario': control = <SelectorUsuario valor={v} onCambio={cambio} departamentoId={valores.departamento_id} vacio={c.vacio} disabled={c.disabled} />; break;
          case 'usuarios': control = <SelectorUsuarios valor={v ?? []} onCambio={cambio} />; break;
          case 'departamento': control = <SelectorDepartamento valor={v} onCambio={cambio} vacio={c.vacio ?? 'Seleccione…'} disabled={c.disabled} />; break;
          case 'tipo_tramite': control = <SelectorTipoTramite valor={v} onCambio={cambio} departamentoId={valores.departamento_id} disabled={c.disabled} />; break;
          case 'datetime': control = <Input type="datetime-local" value={v ?? ''} onChange={(e) => cambio(e.target.value)} disabled={c.disabled} />; break;
          default: control = <Input type={c.tipo ?? 'text'} step={c.paso} value={v ?? ''} onChange={(e) => cambio(e.target.value)} placeholder={c.placeholder} disabled={c.disabled} />;
        }
        return <Campo key={c.nombre} etiqueta={c.etiqueta} requerido={c.requerido} error={errores[c.nombre]} ayuda={c.ayuda} className={span}>{control}</Campo>;
      })}
    </div>
  );
}

/** Modal con formulario: valida campos obligatorios y muestra los errores del servidor junto a cada campo. */
export function ModalFormulario({ abierto, onCerrar, titulo, campos, inicial, onGuardar, textoGuardar = 'Guardar', ancho, antes, despues }:
  { abierto: boolean; onCerrar: () => void; titulo: ReactNode; campos: DefCampo[]; inicial?: Record<string, any>; onGuardar: (v: Record<string, any>) => Promise<unknown>;
    textoGuardar?: string; ancho?: string; antes?: ReactNode; despues?: (v: Record<string, any>, set: (k: string, v: any) => void) => ReactNode }) {
  const [valores, setValores] = useState<Record<string, any>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [guardando, setGuardando] = useState(false);
  const aviso = useAviso();
  useEffect(() => { if (abierto) { setValores(inicial ?? {}); setErrores({}); setError(null); } }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v: any, extra?: any) => {
    setValores((prev) => {
      const nuevo = { ...prev, [k]: v };
      const def = campos.find((c) => c.nombre === k);
      def?.onCambio?.(v, nuevo, (kk, vv) => { nuevo[kk] = vv; }, extra);
      return nuevo;
    });
    setErrores((e) => ({ ...e, [k]: '' }));
  };
  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const faltan: Record<string, string> = {};
    for (const c of campos) if (c.requerido && (!c.visible || c.visible(valores)) && (valores[c.nombre] === undefined || valores[c.nombre] === null || valores[c.nombre] === '')) faltan[c.nombre] = 'Campo obligatorio';
    if (Object.keys(faltan).length) { setErrores(faltan); return; }
    setGuardando(true); setError(null);
    try {
      await onGuardar(valores);
      onCerrar();
    } catch (e) {
      if (e instanceof ApiError && e.campos) setErrores(Object.fromEntries(e.campos.map((c) => [c.campo, c.mensaje])));
      setError(e);
      aviso.error(e);
    } finally { setGuardando(false); }
  };
  return (
    <Modal abierto={abierto} onCerrar={onCerrar} titulo={titulo} ancho={ancho}
      pie={<><Boton variante="secundario" type="button" onClick={onCerrar}>Cancelar</Boton><Boton type="submit" form="form-modal" cargando={guardando}>{textoGuardar}</Boton></>}>
      <form id="form-modal" onSubmit={enviar} className={cx('space-y-4')}>
        {antes}
        <CamposFormulario campos={campos} valores={valores} set={set} errores={errores} />
        {despues?.(valores, set)}
        {error instanceof ApiError && !error.campos && <ErrorCaja error={error} />}
      </form>
    </Modal>
  );
}
