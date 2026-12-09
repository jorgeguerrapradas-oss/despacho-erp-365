import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, FileMinus, Send, Trash2, Wallet, Receipt, ShieldCheck } from 'lucide-react';
import { api, descargar } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_FACTURA, fEur, fFecha, fFechaHora, fNum } from '../lib/formato';
import { Boton, Cabecera, Cargando, ErrorCaja, Insignia, Mapa, Tabla, Tarjeta, useAviso, useConfirmar } from '../components/ui';
import { EditorDocumento } from '../components/EditorDocumento';
import { ModalFormulario } from '../components/Formulario';

const MEDIOS: [string, string][] = [['transferencia', 'Transferencia'], ['domiciliacion', 'Domiciliación'], ['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo'], ['bizum', 'Bizum'], ['cheque', 'Cheque'], ['otro', 'Otro']];
const ESTADOS_PRESUPUESTO: Record<string, { t: string; c: string }> = {
  borrador: { t: 'Borrador', c: 'bg-slate-100 text-slate-700' }, enviado: { t: 'Enviado', c: 'bg-sky-100 text-sky-800' }, aceptado: { t: 'Aceptado', c: 'bg-emerald-100 text-emerald-800' },
  rechazado: { t: 'Rechazado', c: 'bg-red-100 text-red-800' }, facturado: { t: 'Facturado', c: 'bg-violet-100 text-violet-800' },
};
export { ESTADOS_PRESUPUESTO };

export default function FacturaFicha() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nueva = id === 'nueva';
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [cobro, setCobro] = useState(false);
  const [rectificar, setRectificar] = useState(false);
  const { data: f, isLoading, error } = useQuery({ queryKey: ['factura', id], queryFn: () => api.get<any>(`/facturacion/facturas/${id}`), enabled: !nueva });
  if (nueva) return (
    <div><Cabecera titulo="Nueva factura" subtitulo="Se guarda como borrador; el número correlativo se asigna al emitirla (art. 6.1.a RD 1619/2012)" />
      <EditorDocumento tipo="factura" inicial={{ cliente_id: sp.get('cliente_id') ? Number(sp.get('cliente_id')) : undefined, expediente_id: sp.get('expediente_id') ? Number(sp.get('expediente_id')) : undefined }} /></div>
  );
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const borrador = f.estado === 'borrador';
  const pendiente = ['emitida', 'cobro_parcial', 'impagada'].includes(f.estado);
  const ok = () => void qc.invalidateQueries();
  const emitir = async () => {
    if (!(await confirmar({ titulo: 'Emitir factura', mensaje: <>Se asignará el siguiente número correlativo, se fijarán los datos del cliente y se generará la huella encadenada del registro. <b>Después no podrá modificarse</b>; solo rectificarse.</>, boton: 'Emitir' }))) return;
    try { const r = await api.post(`/facturacion/facturas/${f.id}/emitir`); aviso.ok(`Factura ${r.numero} emitida`); ok(); } catch (e) { aviso.error(e); }
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar borrador', mensaje: '¿Eliminar este borrador de factura?', peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/facturacion/facturas/${f.id}`); aviso.ok('Borrador eliminado'); ok(); nav('/facturacion?pestana=facturas'); } catch (e) { aviso.error(e); }
  };
  const borrarCobro = async (k: any) => {
    if (!(await confirmar({ titulo: 'Eliminar cobro', mensaje: `¿Eliminar el cobro de ${fEur(k.importe)}?`, peligro: true }))) return;
    try { await api.del(`/facturacion/cobros/${k.id}`); aviso.ok('Cobro eliminado'); ok(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      <Cabecera titulo={<span className="flex flex-wrap items-center gap-2">{f.numero_completo ? `Factura ${f.numero_completo}` : 'Borrador de factura'}<Mapa mapa={ESTADOS_FACTURA} valor={f.estado} />{f.tipo === 'rectificativa' && <Insignia className="bg-red-50 text-red-700">Rectificativa</Insignia>}</span>}
        subtitulo={<><Link to={`/clientes/${f.cliente_id}`} className="text-marca-700 hover:underline">{f.cliente}</Link>{f.expediente_numero && <> · <Link to={`/expedientes/${f.expediente_id}`} className="font-mono text-marca-700 hover:underline">{f.expediente_numero}</Link></>}</>}
        acciones={<>
          {borrador && puede('facturar') && <Boton variante="exito" icono={<Send className="size-4" />} onClick={emitir}>Emitir factura</Boton>}
          {pendiente && puede('facturar') && <Boton icono={<Wallet className="size-4" />} onClick={() => setCobro(true)}>Registrar cobro</Boton>}
          <Boton variante="secundario" icono={<FileDown className="size-4" />} onClick={() => descargar(`/facturacion/facturas/${f.id}/pdf`).catch(aviso.error)}>PDF</Boton>
          {!borrador && f.tipo !== 'rectificativa' && f.estado !== 'rectificada' && puede('facturar') && <Boton variante="secundario" icono={<FileMinus className="size-4" />} onClick={() => setRectificar(true)}>Rectificar</Boton>}
          {borrador && puede('facturar') && <Boton variante="fantasma" onClick={eliminar}><Trash2 className="size-4 text-red-600" /></Boton>}
        </>} />
      {borrador ? <EditorDocumento tipo="factura" doc={f} /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Tarjeta titulo="Detalle">
              <Tabla filas={f.lineas} columnas={[
                { clave: 'descripcion', titulo: 'Concepto', render: (l) => <span>{l.descripcion}{l.es_suplido && <Insignia className="ml-1 bg-slate-100 text-slate-600">suplido</Insignia>}</span> },
                { clave: 'cantidad', titulo: 'Cant.', className: 'text-right', render: (l) => fNum(l.cantidad, 2) },
                { clave: 'precio', titulo: 'Precio', className: 'text-right', render: (l) => fEur(l.precio) },
                { clave: 'dto', titulo: 'Dto.', oculta: 'sm', className: 'text-right', render: (l) => Number(l.descuento_pct) ? `${fNum(l.descuento_pct, 2)} %` : '—' },
                { clave: 'iva', titulo: 'IVA', className: 'text-right', render: (l) => `${fNum(l.iva_pct)} %` },
                { clave: 'imp', titulo: 'Importe', className: 'text-right', render: (l) => fEur(Number(l.cantidad) * Number(l.precio) * (1 - Number(l.descuento_pct) / 100)) },
              ]} />
              <div className="flex flex-col items-end gap-1 border-t border-slate-100 p-4 text-sm">
                <div className="flex w-64 justify-between"><span>Base imponible</span><b>{fEur(f.base)}</b></div>
                <div className="flex w-64 justify-between"><span>Cuota IVA</span><span>{fEur(f.cuota_iva)}</span></div>
                {Number(f.retencion) !== 0 && <div className="flex w-64 justify-between"><span>Retención IRPF {fNum(f.retencion_pct)} %</span><span>−{fEur(f.retencion)}</span></div>}
                {Number(f.suplidos) !== 0 && <div className="flex w-64 justify-between"><span>Suplidos</span><span>{fEur(f.suplidos)}</span></div>}
                <div className="flex w-64 justify-between border-t pt-1 text-base"><b>Total</b><b>{fEur(f.total)}</b></div>
              </div>
            </Tarjeta>
            <Tarjeta titulo="Cobros">
              <Tabla filas={f.cobros} vacio="Sin cobros registrados" columnas={[
                { clave: 'fecha', titulo: 'Fecha', render: (k) => fFecha(k.fecha) },
                { clave: 'medio', titulo: 'Medio', render: (k) => MEDIOS.find(([m]) => m === k.medio)?.[1] ?? k.medio },
                { clave: 'referencia', titulo: 'Referencia', oculta: 'sm' },
                { clave: 'usuario', titulo: 'Registrado por', oculta: 'md' },
                { clave: 'importe', titulo: 'Importe', className: 'text-right', render: (k) => <b>{fEur(k.importe)}</b> },
                { clave: 'acc', titulo: '', render: (k) => puede('facturar') && f.tipo !== 'rectificativa' && <Boton tam="sm" variante="fantasma" onClick={() => borrarCobro(k)}><Trash2 className="size-3.5 text-red-600" /></Boton> },
              ]} />
              <div className="flex justify-end gap-6 border-t border-slate-100 px-4 py-2 text-sm"><span>Cobrado: <b>{fEur(f.cobrado)}</b></span><span className="text-red-700">Pendiente: <b>{fEur(f.pendiente)}</b></span></div>
            </Tarjeta>
          </div>
          <div className="space-y-4">
            <Tarjeta titulo="Datos fiscales">
              <dl className="space-y-2 p-4 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Fecha de expedición</dt><dd>{fFecha(f.fecha_emision)}</dd></div>
                {f.fecha_operacion && <div className="flex justify-between"><dt className="text-slate-500">Fecha de operación</dt><dd>{fFecha(f.fecha_operacion)}</dd></div>}
                <div className="flex justify-between"><dt className="text-slate-500">Vencimiento</dt><dd>{fFecha(f.fecha_vencimiento)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Forma de pago</dt><dd>{f.forma_pago}</dd></div>
                {f.rectificada_numero && <div className="flex justify-between"><dt className="text-slate-500">Rectifica a</dt><dd><Link className="text-marca-700 hover:underline" to={`/facturacion/facturas/${f.rectifica_id}`}>{f.rectificada_numero}</Link></dd></div>}
                {f.motivo_rectificacion && <div><dt className="text-slate-500">Motivo</dt><dd>{f.motivo_rectificacion}</dd></div>}
                <div><dt className="text-slate-500">Destinatario (al emitir)</dt><dd className="text-xs">{f.cliente_snapshot?.nombre} · {f.cliente_snapshot?.nif}<br />{[f.cliente_snapshot?.direccion, f.cliente_snapshot?.codigo_postal, f.cliente_snapshot?.localidad].filter(Boolean).join(', ')}</dd></div>
              </dl>
            </Tarjeta>
            <Tarjeta titulo={<span className="flex items-center gap-1"><ShieldCheck className="size-4 text-emerald-600" />Registro de facturación</span>}>
              <div className="space-y-2 p-4 text-xs text-slate-600">
                <div><span className="text-slate-500">Huella SHA-256</span><div className="break-all font-mono">{f.huella}</div></div>
                <div><span className="text-slate-500">Huella anterior</span><div className="break-all font-mono">{f.huella_anterior ?? '(primera de la cadena)'}</div></div>
                <div>Generado: {fFechaHora(f.registro_generado_at)}</div>
                <p className="rounded bg-amber-50 p-2 text-amber-900">Registro encadenado preparado para VERI*FACTU (RD 1007/2023 y Orden HAC/1177/2024). El envío a la AEAT y el código QR no están activados: deberá integrarse con un sistema certificado antes de la fecha de obligación.</p>
              </div>
            </Tarjeta>
            {f.observaciones && <Tarjeta titulo="Observaciones"><p className="whitespace-pre-wrap p-4 text-sm">{f.observaciones}</p></Tarjeta>}
          </div>
        </div>
      )}
      <ModalFormulario abierto={cobro} onCerrar={() => setCobro(false)} titulo="Registrar cobro" inicial={{ fecha: new Date().toISOString().slice(0, 10), importe: f.pendiente, medio: 'transferencia' }}
        campos={[
          { nombre: 'fecha', etiqueta: 'Fecha', tipo: 'date', requerido: true, ancho: 1 }, { nombre: 'importe', etiqueta: 'Importe (€)', tipo: 'number', paso: '0.01', requerido: true, ancho: 1 },
          { nombre: 'medio', etiqueta: 'Medio', tipo: 'select', requerido: true, ancho: 1, opciones: MEDIOS, ayuda: Number(f.total) >= 1000 ? 'Efectivo no permitido: importe ≥ 1.000 € (art. 7 Ley 7/2012)' : undefined },
          { nombre: 'referencia', etiqueta: 'Referencia', ancho: 3 },
        ]}
        onGuardar={async (v) => { await api.post(`/facturacion/facturas/${f.id}/cobros`, v); aviso.ok('Cobro registrado'); ok(); }} />
      <ModalFormulario abierto={rectificar} onCerrar={() => setRectificar(false)} titulo={`Rectificar ${f.numero_completo ?? ''}`} textoGuardar="Emitir rectificativa"
        antes={<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Se emitirá una factura rectificativa de la serie R por el importe total en negativo (anulación), que indicará la factura rectificada y el motivo (art. 15 RD 1619/2012). Si procede, cree después una nueva factura con los datos correctos.</p>}
        campos={[{ nombre: 'motivo', etiqueta: 'Motivo de la rectificación', tipo: 'textarea', requerido: true, ancho: 3 }]}
        onGuardar={async (v) => { const r = await api.post(`/facturacion/facturas/${f.id}/rectificar`, v); aviso.ok(`Rectificativa ${r.numero} emitida`); ok(); nav(`/facturacion/facturas/${r.id}`); }} />
    </div>
  );
}

export function PresupuestoFicha() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nuevo = id === 'nuevo';
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['presupuesto', id], queryFn: () => api.get<any>(`/facturacion/presupuestos/${id}`), enabled: !nuevo });
  if (nuevo) return <div><Cabecera titulo="Nuevo presupuesto" /><EditorDocumento tipo="presupuesto" inicial={{ cliente_id: sp.get('cliente_id') ? Number(sp.get('cliente_id')) : undefined }} /></div>;
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const facturar = async () => {
    if (!(await confirmar({ titulo: 'Facturar presupuesto', mensaje: 'Se creará un borrador de factura con las líneas del presupuesto.', boton: 'Crear factura' }))) return;
    try { const r = await api.post(`/facturacion/presupuestos/${p.id}/facturar`); aviso.ok('Borrador de factura creado'); void qc.invalidateQueries(); nav(`/facturacion/facturas/${r.id}`); } catch (e) { aviso.error(e); }
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar presupuesto', mensaje: `¿Eliminar ${p.numero}?`, peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/facturacion/presupuestos/${p.id}`); aviso.ok('Presupuesto eliminado'); void qc.invalidateQueries(); nav('/facturacion?pestana=presupuestos'); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      <Cabecera titulo={<span className="flex items-center gap-2">Presupuesto {p.numero}<Mapa mapa={ESTADOS_PRESUPUESTO} valor={p.estado} /></span>} subtitulo={p.cliente}
        acciones={puede('facturar') && p.estado !== 'facturado' && <>
          <Boton variante="exito" icono={<Receipt className="size-4" />} onClick={facturar}>Facturar</Boton>
          <Boton variante="fantasma" onClick={eliminar}><Trash2 className="size-4 text-red-600" /></Boton>
        </>} />
      {p.estado === 'facturado' ? <Tarjeta className="p-4 text-sm">Presupuesto facturado: {fEur(p.total)}. Consulte la factura en el listado de facturas del cliente.</Tarjeta> : <EditorDocumento tipo="presupuesto" doc={p} />}
    </div>
  );
}
