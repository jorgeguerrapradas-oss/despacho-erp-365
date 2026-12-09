import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, FolderPlus, Mail, MapPin, Pencil, Phone, ShieldCheck, Trash2, User, Landmark, Eraser, Unlock, Receipt } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_CLIENTE, TIPOS_CLIENTE, fEur, fFecha, fFechaHora } from '../lib/formato';
import { Boton, Cabecera, Campo, Cargando, ErrorCaja, Input, Insignia, Kpi, Mapa, Modal, Pestanas, Tabla, Tarjeta, Vacio, useAviso, useConfirmar } from '../components/ui';
import { ModalCliente } from '../components/clientes';
import { ModalExpediente, TablaExpedientes } from '../components/expedientes';
import { PanelDocumentos } from '../components/documentos';
import { TablaFacturas } from '../components/facturas';
import { PanelComunicaciones } from '../components/comunicaciones';
import { ListaTareas } from '../components/tareas';
import { Timeline } from '../components/Timeline';
import { TablaTrabajadores } from '../components/laboral';
import { TablaVehiculos } from '../components/vehiculos';
import { ObligacionesCliente } from '../components/fiscal';
import { ModalFormulario } from '../components/Formulario';

const Dato = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <div><dt className="text-xs font-medium text-slate-500">{etiqueta}</dt><dd className="mt-0.5 text-sm text-slate-900">{children || <span className="text-slate-400">—</span>}</dd></div>
);

export default function ClienteFicha() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const pestana = sp.get('pestana') ?? 'generales';
  const { puede } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [editar, setEditar] = useState(false);
  const [nuevoExp, setNuevoExp] = useState(false);
  const [consent, setConsent] = useState(false);
  const [anonimizar, setAnonimizar] = useState(false);
  const [confirmacion, setConfirmacion] = useState('');
  const [rgpd, setRgpd] = useState<'bloquear' | 'desbloquear' | null>(null);
  const { data: c, isLoading, error } = useQuery({ queryKey: ['cliente', id], queryFn: () => api.get<any>(`/clientes/${id}`) });
  const { data: actividad = [] } = useQuery({ queryKey: ['cliente-actividad', id], queryFn: () => api.get<any[]>(`/clientes/${id}/actividad`), enabled: pestana === 'historico' });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCaja error={error} />;
  const cid = Number(id);
  const r = c.resumen;
  const empleador = ['empresa', 'autonomo', 'entidad'].includes(c.tipo);
  const pestanas = [
    { id: 'generales', titulo: 'Datos generales' },
    { id: 'expedientes', titulo: 'Expedientes', n: r.expedientes },
    { id: 'documentacion', titulo: 'Documentación', n: r.documentos },
    ...(puede('ver_facturacion') ? [{ id: 'facturacion', titulo: 'Facturación' }] : []),
    { id: 'comunicaciones', titulo: 'Comunicaciones', n: r.comunicaciones },
    { id: 'tareas', titulo: 'Tareas', n: r.tareas_pendientes },
    { id: 'historico', titulo: 'Histórico de actuaciones' },
    ...(empleador ? [{ id: 'trabajadores', titulo: 'Trabajadores', n: r.trabajadores }] : []),
    { id: 'vehiculos', titulo: 'Vehículos', n: r.vehiculos },
    { id: 'fiscal', titulo: 'Obligaciones fiscales' },
    { id: 'rgpd', titulo: 'Protección de datos' },
  ];
  const ejecutarAnonimizar = async () => {
    try { await api.post(`/admin/clientes/${cid}/anonimizar`, { confirmacion }); aviso.ok('Cliente anonimizado'); setAnonimizar(false); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  const revocar = async (k: any) => {
    if (!(await confirmar({ titulo: 'Revocar consentimiento', mensaje: `Se registrará la revocación de «${k.finalidad}» (art. 7.3 RGPD).`, boton: 'Revocar' }))) return;
    try { await api.post(`/clientes/${cid}/consentimientos/${k.id}/revocar`); aviso.ok('Consentimiento revocado'); void qc.invalidateQueries({ queryKey: ['cliente', id] }); } catch (e) { aviso.error(e); }
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar cliente', mensaje: 'Solo pueden eliminarse clientes sin expedientes, facturas ni documentos. ¿Eliminar definitivamente?', peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/clientes/${cid}`); aviso.ok('Cliente eliminado'); nav('/clientes'); } catch (e) { aviso.error(e); }
  };

  return (
    <div>
      <Cabecera titulo={<span className="flex flex-wrap items-center gap-2">{c.nombre}<Mapa mapa={ESTADOS_CLIENTE} valor={c.estado} /></span>}
        subtitulo={<span className="font-mono">{c.codigo}</span>}
        acciones={<>
          {puede('escribir') && c.estado !== 'bloqueado' && <Boton icono={<FolderPlus className="size-4" />} onClick={() => setNuevoExp(true)}>Nuevo expediente</Boton>}
          {puede('facturar') && c.estado !== 'bloqueado' && <Boton variante="secundario" icono={<Receipt className="size-4" />} onClick={() => nav(`/facturacion/facturas/nueva?cliente_id=${cid}`)}>Nueva factura</Boton>}
          {puede('escribir') && c.estado !== 'bloqueado' && <Boton variante="secundario" icono={<Pencil className="size-4" />} onClick={() => setEditar(true)}>Editar</Boton>}
          {puede('eliminar') && <Boton variante="fantasma" title="Eliminar" onClick={eliminar}><Trash2 className="size-4 text-red-600" /></Boton>}
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Kpi titulo="Expedientes abiertos" valor={r.expedientes_abiertos} detalle={`${r.expedientes} en total`} onClick={() => setSp({ pestana: 'expedientes' })} />
        <Kpi titulo="Documentación pendiente" valor={r.documentos_pendientes} color="#d97706" onClick={() => setSp({ pestana: 'expedientes' })} />
        <Kpi titulo="Tareas pendientes" valor={r.tareas_pendientes} color="#7c3aed" onClick={() => setSp({ pestana: 'tareas' })} />
        {puede('ver_facturacion') && <Kpi titulo="Facturado (total)" valor={fEur(r.facturado)} color="#059669" onClick={() => setSp({ pestana: 'facturacion' })} />}
        {puede('ver_facturacion') && <Kpi titulo="Pendiente de cobro" valor={fEur(r.pendiente_cobro)} color="#dc2626" onClick={() => setSp({ pestana: 'facturacion' })} />}
        <Kpi titulo="Trabajadores / vehículos" valor={`${r.trabajadores} / ${r.vehiculos}`} color="#2563eb" />
      </div>
      <Pestanas pestanas={pestanas} activa={pestana} onCambio={(p) => setSp({ pestana: p }, { replace: true })} />

      {pestana === 'generales' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Tarjeta titulo="Identificación y contacto" className="lg:col-span-2">
            <dl className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <Dato etiqueta="Tipo de cliente">{TIPOS_CLIENTE[c.tipo]}</Dato>
              <Dato etiqueta="DNI / NIE / CIF"><span className="font-mono">{c.nif}</span></Dato>
              <Dato etiqueta="Fecha de alta">{fFecha(c.fecha_alta)}{c.fecha_baja && ` · baja ${fFecha(c.fecha_baja)}`}</Dato>
              <Dato etiqueta="Dirección"><span className="flex gap-1"><MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />{[c.direccion, [c.codigo_postal, c.localidad].filter(Boolean).join(' '), c.provincia].filter(Boolean).join(', ')}</span></Dato>
              <Dato etiqueta="Teléfono">{c.telefono && <a className="flex items-center gap-1 text-marca-700 hover:underline" href={`tel:${c.telefono}`}><Phone className="size-3.5" />{c.telefono}</a>}</Dato>
              <Dato etiqueta="Correo electrónico">{c.email && <a className="flex items-center gap-1 text-marca-700 hover:underline" href={`mailto:${c.email}`}><Mail className="size-3.5" />{c.email}</a>}</Dato>
              <Dato etiqueta="Persona de contacto">{c.persona_contacto && <span className="flex items-center gap-1"><User className="size-3.5 text-slate-400" />{c.persona_contacto}</span>}</Dato>
              <Dato etiqueta="Datos bancarios"><span className="flex items-center gap-1 font-mono text-xs"><Landmark className="size-3.5 text-slate-400" />{c.iban ?? c.iban_enmascarado}</span>{c.titular_cuenta && <span className="text-xs text-slate-500">Titular: {c.titular_cuenta}</span>}</Dato>
              <Dato etiqueta="Alta registrada por">{c.creado_por}</Dato>
            </dl>
          </Tarjeta>
          <Tarjeta titulo="Observaciones internas">
            <p className="whitespace-pre-wrap p-4 text-sm text-slate-700">{c.observaciones || <span className="text-slate-400">Sin observaciones</span>}</p>
          </Tarjeta>
        </div>
      )}
      {pestana === 'expedientes' && <Tarjeta><TablaExpedientes filtros={{ cliente_id: cid, incluir_archivados: 'true' }} ocultar={['cliente']} /></Tarjeta>}
      {pestana === 'documentacion' && <Tarjeta><PanelDocumentos filtros={{ cliente_id: cid }} /></Tarjeta>}
      {pestana === 'facturacion' && <Tarjeta><TablaFacturas filtros={{ cliente_id: cid }} ocultarCliente /></Tarjeta>}
      {pestana === 'comunicaciones' && <Tarjeta><PanelComunicaciones filtros={{ cliente_id: cid }} contexto={{ cliente_id: cid }} /></Tarjeta>}
      {pestana === 'tareas' && <Tarjeta><ListaTareas filtros={{ cliente_id: cid }} nuevaInicial={{ cliente_id: cid }} /></Tarjeta>}
      {pestana === 'historico' && <Tarjeta className="p-4"><Timeline eventos={actividad} mostrarExpediente /></Tarjeta>}
      {pestana === 'trabajadores' && <Tarjeta><TablaTrabajadores filtros={{ empresa_id: cid }} empresaId={cid} /></Tarjeta>}
      {pestana === 'vehiculos' && <Tarjeta><TablaVehiculos filtros={{ cliente_id: cid }} clienteId={cid} /></Tarjeta>}
      {pestana === 'fiscal' && <Tarjeta><ObligacionesCliente clienteId={cid} /></Tarjeta>}
      {pestana === 'rgpd' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Tarjeta className="lg:col-span-2" titulo="Registro de consentimientos (arts. 6.1.a y 7 RGPD)"
            acciones={puede('escribir') && <Boton tam="sm" icono={<ShieldCheck className="size-4" />} onClick={() => setConsent(true)}>Registrar</Boton>}>
            {c.consentimientos.length ? (
              <Tabla filas={c.consentimientos} columnas={[
                { clave: 'finalidad', titulo: 'Finalidad' },
                { clave: 'otorgado', titulo: 'Sentido', render: (k) => k.revocado_at ? <Insignia className="bg-slate-200 text-slate-700">Revocado {fFecha(k.revocado_at)}</Insignia> : k.otorgado ? <Insignia className="bg-emerald-100 text-emerald-800">Otorgado</Insignia> : <Insignia className="bg-red-100 text-red-800">Denegado</Insignia> },
                { clave: 'medio', titulo: 'Medio', oculta: 'sm' },
                { clave: 'fecha', titulo: 'Fecha', render: (k) => <span className="text-xs">{fFechaHora(k.fecha)}<br />{k.usuario}</span> },
                { clave: 'acc', titulo: '', render: (k) => puede('escribir') && k.otorgado && !k.revocado_at && <Boton tam="sm" variante="secundario" onClick={() => revocar(k)}>Revocar</Boton> },
              ]} />
            ) : <Vacio texto="No hay consentimientos registrados. La base jurídica de la prestación del servicio es la ejecución del contrato (art. 6.1.b RGPD); registre aquí los consentimientos adicionales (comunicaciones comerciales, WhatsApp, etc.)." />}
          </Tarjeta>
          <Tarjeta titulo="Conservación y supresión">
            <div className="space-y-3 p-4 text-sm text-slate-700">
              <p>Al finalizar la relación, los datos se <b>bloquean</b> (art. 32 LOPDGDD) durante los plazos de prescripción y conservación obligatoria, y después se suprimen o anonimizan.</p>
              {puede('admin') ? <div className="flex flex-wrap gap-2">
                {c.estado !== 'bloqueado' ? <Boton variante="peligro" icono={<Ban className="size-4" />} onClick={() => setRgpd('bloquear')}>Bloquear datos</Boton>
                  : <>
                    <Boton variante="secundario" icono={<Unlock className="size-4" />} onClick={() => setRgpd('desbloquear')}>Desbloquear</Boton>
                    <Boton variante="peligro" icono={<Eraser className="size-4" />} onClick={() => { setConfirmacion(''); setAnonimizar(true); }}>Anonimizar</Boton>
                  </>}
              </div> : <p className="text-xs text-slate-500">El bloqueo y la anonimización solo pueden realizarlos los administradores.</p>}
            </div>
          </Tarjeta>
        </div>
      )}

      <ModalCliente abierto={editar} onCerrar={() => setEditar(false)} cliente={c} />
      <ModalExpediente abierto={nuevoExp} onCerrar={() => setNuevoExp(false)} inicial={{ cliente_id: cid }} />
      <ModalFormulario abierto={consent} onCerrar={() => setConsent(false)} titulo="Registrar consentimiento" inicial={{ otorgado: true, medio: 'Firma en documento' }}
        campos={[
          { nombre: 'finalidad', etiqueta: 'Finalidad', requerido: true, ancho: 3, placeholder: 'Envío de comunicaciones por WhatsApp' },
          { nombre: 'otorgado', etiqueta: 'Otorgado', tipo: 'checkbox', ancho: 1 },
          { nombre: 'medio', etiqueta: 'Medio de obtención', ancho: 2 },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
        ]}
        onGuardar={async (v) => { await api.post(`/clientes/${cid}/consentimientos`, v); aviso.ok('Consentimiento registrado'); void qc.invalidateQueries({ queryKey: ['cliente', id] }); }} />
      <ModalFormulario abierto={!!rgpd} onCerrar={() => setRgpd(null)} titulo={rgpd === 'bloquear' ? 'Bloquear datos del cliente (art. 32 LOPDGDD)' : 'Desbloquear datos del cliente'}
        textoGuardar={rgpd === 'bloquear' ? 'Bloquear' : 'Desbloquear'}
        antes={rgpd === 'bloquear' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Los datos quedarán a disposición exclusiva de jueces y tribunales, Ministerio Fiscal y administraciones públicas competentes durante el plazo de prescripción de las posibles responsabilidades. Solo el administrador podrá acceder a ellos. El cliente no debe tener expedientes abiertos.</p>}
        campos={[{ nombre: 'motivo', etiqueta: 'Motivo', requerido: true, ancho: 3, tipo: 'textarea', placeholder: 'Fin de la relación contractual / solicitud de supresión del interesado (art. 17 RGPD)…' }]}
        onGuardar={async (v) => { await api.post(`/admin/clientes/${cid}/${rgpd}`, v); aviso.ok(rgpd === 'bloquear' ? 'Datos bloqueados' : 'Cliente desbloqueado'); void qc.invalidateQueries(); if (rgpd === 'bloquear') nav('/clientes'); }} />
      <Modal abierto={anonimizar} onCerrar={() => setAnonimizar(false)} titulo="Anonimizar cliente" ancho="max-w-md"
        pie={<><Boton variante="secundario" onClick={() => setAnonimizar(false)}>Cancelar</Boton><Boton variante="peligro" disabled={confirmacion !== c.codigo} onClick={ejecutarAnonimizar}>Anonimizar definitivamente</Boton></>}>
        <div className="space-y-3 text-sm">
          <p>Se eliminarán de forma <b>irreversible</b> los datos personales, documentos y consentimientos del cliente. Se conservan los datos económicos mínimos exigidos por la normativa mercantil y tributaria.</p>
          <Campo etiqueta={`Escriba ${c.codigo} para confirmar`}><Input value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} /></Campo>
        </div>
      </Modal>
      <p className="mt-6 text-xs text-slate-400">El acceso a esta ficha queda registrado en el registro de auditoría. <Link to="/clientes" className="underline">Volver a clientes</Link></p>
    </div>
  );
}
