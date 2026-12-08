import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useConceptos } from '../lib/datos';
import { fEur, hoyISO } from '../lib/formato';
import { Boton, Campo, ErrorCaja, Input, Select, Tarjeta, Textarea, useAviso } from './ui';
import { SelectorCliente, SelectorExpediente } from './selectores';

export interface Linea { concepto_id?: number | null; descripcion: string; cantidad: number | string; precio: number | string; descuento_pct: number | string; iva_pct: number | string; es_suplido?: boolean }
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Mismo cálculo que el servidor (suplidos fuera de la base imponible: art. 78.Tres.3.º LIVA). */
export function calcular(lineas: Linea[], retPct: number) {
  let base = 0, suplidos = 0;
  const porTipo = new Map<number, number>();
  for (const l of lineas) {
    const imp = r2(Number(l.cantidad || 0) * Number(l.precio || 0) * (1 - Number(l.descuento_pct || 0) / 100));
    if (l.es_suplido) { suplidos += imp; continue; }
    base += imp; porTipo.set(Number(l.iva_pct), (porTipo.get(Number(l.iva_pct)) ?? 0) + imp);
  }
  let cuota = 0;
  const desglose = [...porTipo].map(([pct, b]) => { const c = r2(b * pct / 100); cuota += c; return { pct, base: r2(b), cuota: c }; });
  const retencion = r2(base * retPct / 100);
  return { base: r2(base), cuota_iva: r2(cuota), retencion, suplidos: r2(suplidos), total: r2(base + cuota - retencion + suplidos), desglose };
}

const vacia = (): Linea => ({ descripcion: '', cantidad: 1, precio: 0, descuento_pct: 0, iva_pct: 21 });

export function EditorDocumento({ tipo, doc, inicial }: { tipo: 'factura' | 'presupuesto'; doc?: any; inicial?: Record<string, any> }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const { data: conceptos = [] } = useConceptos();
  const [cab, setCab] = useState<Record<string, any>>({});
  const [lineas, setLineas] = useState<Linea[]>([vacia()]);
  const [error, setError] = useState<unknown>(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (doc) {
      setCab({ cliente_id: doc.cliente_id, expediente_id: doc.expediente_id, retencion_pct: Number(doc.retencion_pct), observaciones: doc.observaciones ?? '', forma_pago: doc.forma_pago ?? '',
        fecha_operacion: doc.fecha_operacion ?? '', fecha: doc.fecha ?? '', validez_dias: doc.validez_dias ?? 30, estado: doc.estado });
      setLineas(doc.lineas.map((l: any) => ({ concepto_id: l.concepto_id, descripcion: l.descripcion, cantidad: Number(l.cantidad), precio: Number(l.precio), descuento_pct: Number(l.descuento_pct), iva_pct: Number(l.iva_pct), es_suplido: l.es_suplido })));
    } else setCab({ retencion_pct: 0, forma_pago: 'Transferencia bancaria', fecha: hoyISO(), validez_dias: 30, estado: 'borrador', ...inicial });
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const tot = useMemo(() => calcular(lineas, Number(cab.retencion_pct || 0)), [lineas, cab.retencion_pct]);
  const setL = (i: number, k: keyof Linea, v: any) => setLineas(lineas.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const elegirConcepto = (i: number, idc: string) => {
    const c = conceptos.find((x: any) => x.id === Number(idc));
    if (!c) { setL(i, 'concepto_id', null); return; }
    setLineas(lineas.map((l, j) => (j === i ? { ...l, concepto_id: c.id, descripcion: c.descripcion, precio: Number(c.precio), iva_pct: Number(c.iva_pct), es_suplido: c.es_suplido } : l)));
    if (c.aplica_retencion && !Number(cab.retencion_pct) && cab.retencion_sugerida !== false) setCab({ ...cab, retencion_pct: 15, retencion_sugerida: false });
  };
  const guardar = async () => {
    setError(null);
    if (!cab.cliente_id) { setError(new Error('Seleccione el cliente')); return; }
    if (lineas.some((l) => !l.descripcion.trim())) { setError(new Error('Todas las líneas necesitan descripción')); return; }
    const cuerpo: any = { cliente_id: cab.cliente_id, expediente_id: cab.expediente_id || null, retencion_pct: Number(cab.retencion_pct || 0), observaciones: cab.observaciones,
      lineas: lineas.map((l) => ({ ...l, concepto_id: l.concepto_id || undefined, iva_pct: l.es_suplido ? 0 : Number(l.iva_pct) })) };
    if (tipo === 'factura') { cuerpo.forma_pago = cab.forma_pago; cuerpo.fecha_operacion = cab.fecha_operacion || undefined; }
    else { cuerpo.fecha = cab.fecha || undefined; cuerpo.validez_dias = cab.validez_dias; cuerpo.estado = cab.estado; }
    const ruta = tipo === 'factura' ? '/facturacion/facturas' : '/facturacion/presupuestos';
    setGuardando(true);
    try {
      if (doc) { await api.put(`${ruta}/${doc.id}`, cuerpo); aviso.ok('Cambios guardados'); }
      else { const r = await api.post(ruta, cuerpo); aviso.ok(tipo === 'factura' ? 'Borrador de factura creado' : `Presupuesto ${r.numero} creado`); nav(`/facturacion/${tipo === 'factura' ? 'facturas' : 'presupuestos'}/${r.id}`, { replace: true }); }
      void qc.invalidateQueries();
    } catch (e) { setError(e); if (!(e instanceof ApiError)) aviso.error(e); } finally { setGuardando(false); }
  };
  return (
    <div className="space-y-4">
      <Tarjeta titulo="Datos generales">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Cliente" requerido className="lg:col-span-2"><SelectorCliente valor={cab.cliente_id} onCambio={(v) => setCab({ ...cab, cliente_id: v, expediente_id: null })} disabled={!!doc && tipo === 'factura'} /></Campo>
          <Campo etiqueta="Expediente (opcional)" className="lg:col-span-2"><SelectorExpediente valor={cab.expediente_id} clienteId={cab.cliente_id} onCambio={(v) => setCab({ ...cab, expediente_id: v })} /></Campo>
          <Campo etiqueta="Retención IRPF" ayuda="15 % general; 7 % en inicio de actividad (art. 101.5 LIRPF). Solo si el cliente es empresario o profesional.">
            <Select value={cab.retencion_pct ?? 0} onChange={(e) => setCab({ ...cab, retencion_pct: Number(e.target.value) })} opciones={[[0, 'Sin retención'], [7, '7 %'], [15, '15 %'], [19, '19 %'], [1, '1 %'], [2, '2 %']]} /></Campo>
          {tipo === 'factura' ? <>
            <Campo etiqueta="Forma de pago"><Input value={cab.forma_pago ?? ''} onChange={(e) => setCab({ ...cab, forma_pago: e.target.value })} /></Campo>
            <Campo etiqueta="Fecha de operación" ayuda="Solo si es distinta de la de expedición (art. 6.1.f RD 1619/2012)"><Input type="date" value={cab.fecha_operacion ?? ''} onChange={(e) => setCab({ ...cab, fecha_operacion: e.target.value })} /></Campo>
          </> : <>
            <Campo etiqueta="Fecha"><Input type="date" value={cab.fecha ?? ''} onChange={(e) => setCab({ ...cab, fecha: e.target.value })} /></Campo>
            <Campo etiqueta="Validez (días)"><Input type="number" min={1} value={cab.validez_dias ?? 30} onChange={(e) => setCab({ ...cab, validez_dias: e.target.value })} /></Campo>
            <Campo etiqueta="Estado"><Select value={cab.estado ?? 'borrador'} onChange={(e) => setCab({ ...cab, estado: e.target.value })} opciones={[['borrador', 'Borrador'], ['enviado', 'Enviado'], ['aceptado', 'Aceptado'], ['rechazado', 'Rechazado']]} /></Campo>
          </>}
        </div>
      </Tarjeta>
      <Tarjeta titulo="Conceptos" acciones={<Boton tam="sm" variante="secundario" icono={<Plus className="size-3.5" />} onClick={() => setLineas([...lineas, vacia()])}>Añadir línea</Boton>}>
        <div className="space-y-3 p-3">
          {lineas.map((l, i) => {
            const imp = r2(Number(l.cantidad || 0) * Number(l.precio || 0) * (1 - Number(l.descuento_pct || 0) / 100));
            return (
              <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-12">
                <div className="sm:col-span-3"><Select value={l.concepto_id ?? ''} onChange={(e) => elegirConcepto(i, e.target.value)} vacio="Concepto habitual…" opciones={conceptos.filter((c: any) => c.activo).map((c: any) => [c.id, `${c.codigo} · ${c.descripcion}`])} /></div>
                <div className="sm:col-span-9"><Input value={l.descripcion} onChange={(e) => setL(i, 'descripcion', e.target.value)} placeholder="Descripción del servicio" /></div>
                <Campo etiqueta="Cantidad" className="sm:col-span-2"><Input type="number" step="0.01" value={l.cantidad} onChange={(e) => setL(i, 'cantidad', e.target.value)} /></Campo>
                <Campo etiqueta="Precio (€)" className="sm:col-span-2"><Input type="number" step="0.01" value={l.precio} onChange={(e) => setL(i, 'precio', e.target.value)} /></Campo>
                <Campo etiqueta="Dto. %" className="sm:col-span-2"><Input type="number" step="0.01" value={l.descuento_pct} onChange={(e) => setL(i, 'descuento_pct', e.target.value)} /></Campo>
                <Campo etiqueta="IVA" className="sm:col-span-2"><Select disabled={l.es_suplido} value={l.es_suplido ? 0 : l.iva_pct} onChange={(e) => setL(i, 'iva_pct', Number(e.target.value))} opciones={[[21, '21 %'], [10, '10 %'], [4, '4 %'], [0, '0 % / exento']]} /></Campo>
                <label className="flex items-end gap-1.5 pb-2 text-xs sm:col-span-2" title="Gastos pagados en nombre y por cuenta del cliente: no forman parte de la base imponible"><input type="checkbox" className="accent-marca-700" checked={!!l.es_suplido} onChange={(e) => setL(i, 'es_suplido', e.target.checked)} />Suplido</label>
                <div className="flex items-end justify-between gap-2 pb-1 sm:col-span-2"><b className="text-sm">{fEur(imp)}</b>
                  <Boton tam="sm" variante="fantasma" disabled={lineas.length === 1} onClick={() => setLineas(lineas.filter((_, j) => j !== i))}><Trash2 className="size-4 text-red-600" /></Boton></div>
              </div>
            );
          })}
        </div>
        <div className="flex flex-col items-end gap-1 border-t border-slate-100 p-4 text-sm">
          <div className="flex w-full max-w-xs justify-between"><span>Base imponible</span><b>{fEur(tot.base)}</b></div>
          {tot.desglose.map((d) => <div key={d.pct} className="flex w-full max-w-xs justify-between text-slate-600"><span>IVA {d.pct} % s/ {fEur(d.base)}</span><span>{fEur(d.cuota)}</span></div>)}
          {tot.retencion > 0 && <div className="flex w-full max-w-xs justify-between text-slate-600"><span>Retención IRPF {cab.retencion_pct} %</span><span>−{fEur(tot.retencion)}</span></div>}
          {tot.suplidos !== 0 && <div className="flex w-full max-w-xs justify-between text-slate-600"><span>Suplidos</span><span>{fEur(tot.suplidos)}</span></div>}
          <div className="flex w-full max-w-xs justify-between border-t border-slate-200 pt-1 text-base"><span className="font-semibold">Total</span><b>{fEur(tot.total)}</b></div>
        </div>
      </Tarjeta>
      <Tarjeta titulo="Observaciones"><div className="p-3"><Textarea value={cab.observaciones ?? ''} onChange={(e) => setCab({ ...cab, observaciones: e.target.value })} /></div></Tarjeta>
      <ErrorCaja error={error} />
      <div className="flex justify-end"><Boton icono={<Save className="size-4" />} cargando={guardando} onClick={guardar}>{doc ? 'Guardar cambios' : tipo === 'factura' ? 'Guardar borrador' : 'Crear presupuesto'}</Boton></div>
    </div>
  );
}
