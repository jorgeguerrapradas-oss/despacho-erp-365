import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { diasHasta, fFecha } from '../lib/formato';
import { Boton, Cargando, Insignia, Paginador, Tabla, cx, useAviso, useConfirmar } from './ui';
import { ModalFormulario, type DefCampo } from './Formulario';

export const ESTADOS_TRABAJADOR: Record<string, { t: string; c: string }> = {
  alta: { t: 'Alta', c: 'bg-emerald-100 text-emerald-800' }, baja: { t: 'Baja', c: 'bg-slate-200 text-slate-700' },
  it: { t: 'Incapacidad temporal', c: 'bg-orange-100 text-orange-800' }, excedencia: { t: 'Excedencia', c: 'bg-violet-100 text-violet-800' },
};
const TIPOS_CONTRATO = ['Indefinido ordinario', 'Indefinido fijo-discontinuo', 'Temporal por circunstancias de la producción', 'Temporal por sustitución', 'Formativo (formación en alternancia)', 'Formativo (práctica profesional)', 'Relevo', 'Otro'];

const CAMPOS = (empresaFija: boolean, verNaf: boolean): DefCampo[] => [
  { nombre: 's1', etiqueta: 'Trabajador', tipo: 'seccion' },
  ...(empresaFija ? [] : [{ nombre: 'empresa_id', etiqueta: 'Empresa (cliente empleador)', tipo: 'cliente' as const, requerido: true, ancho: 3 as const }]),
  { nombre: 'nombre', etiqueta: 'Nombre y apellidos', requerido: true, ancho: 2 },
  { nombre: 'nif', etiqueta: 'DNI / NIE', ancho: 1 },
  ...(verNaf ? [{ nombre: 'naf', etiqueta: 'Nº afiliación Seg. Social', ancho: 1 as const, ayuda: '12 dígitos · se guarda cifrado' }] : []),
  { nombre: 'fecha_nacimiento', etiqueta: 'Fecha de nacimiento', tipo: 'date', ancho: 1 },
  { nombre: 'telefono', etiqueta: 'Teléfono', ancho: 1 },
  { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email', ancho: 3 },
  { nombre: 's2', etiqueta: 'Contrato', tipo: 'seccion' },
  { nombre: 'puesto', etiqueta: 'Puesto', ancho: 2 },
  { nombre: 'grupo_cotizacion', etiqueta: 'Grupo de cotización', ancho: 1 },
  { nombre: 'tipo_contrato', etiqueta: 'Modalidad de contrato', tipo: 'select', ancho: 2, opciones: TIPOS_CONTRATO.map((t) => [t, t]) },
  { nombre: 'codigo_contrato', etiqueta: 'Clave de contrato', ancho: 1, placeholder: '100', ayuda: '3 dígitos (SEPE)' },
  { nombre: 'jornada', etiqueta: 'Jornada', ancho: 1, placeholder: 'Completa / Parcial 50 %' },
  { nombre: 'convenio', etiqueta: 'Convenio colectivo', ancho: 2 },
  { nombre: 'fecha_alta', etiqueta: 'Fecha de alta', tipo: 'date', ancho: 1 },
  { nombre: 'fecha_fin_contrato', etiqueta: 'Fin de contrato', tipo: 'date', ancho: 1, ayuda: 'Genera un vencimiento con preaviso' },
  { nombre: 'estado', etiqueta: 'Situación', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(ESTADOS_TRABAJADOR).map(([k, v]) => [k, v.t]) },
  { nombre: 'fecha_baja', etiqueta: 'Fecha de baja', tipo: 'date', ancho: 1, visible: (v) => v.estado === 'baja' },
  { nombre: 'motivo_baja', etiqueta: 'Motivo de baja', ancho: 2, visible: (v) => v.estado === 'baja' },
  { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 3 },
];

export function ModalTrabajador({ abierto, onCerrar, trabajador, empresaId }: { abierto: boolean; onCerrar: () => void; trabajador?: any; empresaId?: number }) {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { puede } = useAuth();
  const verNaf = puede('ver_datos_bancarios');
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo={trabajador ? `Editar trabajador · ${trabajador.nombre}` : 'Nuevo trabajador'} ancho="max-w-3xl"
      campos={CAMPOS(!!empresaId || !!trabajador, verNaf)} inicial={trabajador ? { ...trabajador, naf: trabajador.naf ?? '' } : { estado: 'alta', empresa_id: empresaId }}
      onGuardar={async (v) => {
        const d: any = { ...v };
        if (!verNaf || (trabajador && d.naf === (trabajador.naf ?? ''))) delete d.naf;
        if (trabajador) {
          for (const k of ['id', 'empresa', 'empresa_codigo', 'naf_cifrado', 'naf_ultimos', 'naf_enmascarado', 'created_at', 'updated_at', 'expedientes']) delete d[k];
          await api.put(`/laboral/trabajadores/${trabajador.id}`, d); aviso.ok('Trabajador actualizado');
        } else { await api.post('/laboral/trabajadores', { ...d, empresa_id: d.empresa_id ?? empresaId }); aviso.ok('Trabajador registrado'); }
        void qc.invalidateQueries();
      }} />
  );
}

export function TablaTrabajadores({ filtros, empresaId }: { filtros: Record<string, any>; empresaId?: number }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [pagina, setPagina] = useState(1);
  const [editar, setEditar] = useState<any>(undefined);
  const { data, isLoading } = useQuery({ queryKey: ['trabajadores', filtros, pagina], queryFn: () => api.get<any>(`/laboral/trabajadores${qs({ ...filtros, pagina, por_pagina: 50 })}`) });
  const abrir = async (id: number) => { try { setEditar(await api.get(`/laboral/trabajadores/${id}`)); } catch (e) { aviso.error(e); } };
  const eliminar = async (t: any) => {
    if (!(await confirmar({ titulo: 'Eliminar trabajador', mensaje: `¿Eliminar a ${t.nombre}? Si tiene expedientes o documentos, márquelo como baja.`, peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/laboral/trabajadores/${t.id}`); aviso.ok('Trabajador eliminado'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      {puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Plus className="size-4" />} onClick={() => setEditar(null)}>Nuevo trabajador</Boton></div>}
      {isLoading ? <Cargando /> : <>
        <Tabla filas={data.datos} vacio="No hay trabajadores" onFila={(t) => abrir(t.id)} columnas={[
          { clave: 'nombre', titulo: 'Trabajador', render: (t) => <div><div className="font-medium">{t.nombre}</div><div className="text-xs text-slate-500">{t.nif ?? '—'}{t.naf_ultimos && ` · NAF ****${t.naf_ultimos}`}</div></div> },
          ...(empresaId ? [] : [{ clave: 'empresa', titulo: 'Empresa', oculta: 'md' as const, render: (t: any) => <span className="text-xs">{t.empresa}</span> }]),
          { clave: 'puesto', titulo: 'Puesto / contrato', oculta: 'sm', render: (t) => <span className="text-xs">{t.puesto}<br /><span className="text-slate-500">{t.tipo_contrato}{t.codigo_contrato && ` (${t.codigo_contrato})`} · {t.jornada}</span></span> },
          { clave: 'fecha_alta', titulo: 'Alta', oculta: 'lg', render: (t) => fFecha(t.fecha_alta) },
          { clave: 'fin', titulo: 'Fin contrato', render: (t) => {
            if (!t.fecha_fin_contrato) return <span className="text-xs text-slate-400">Indefinido</span>;
            const d = diasHasta(t.fecha_fin_contrato)!;
            return <span className={cx(t.estado !== 'baja' && d < 0 && 'font-semibold text-red-700', t.estado !== 'baja' && d >= 0 && d <= 30 && 'font-semibold text-orange-600')}>{fFecha(t.fecha_fin_contrato)}{t.estado !== 'baja' && d >= 0 && d <= 30 && ` (${d} d)`}</span>;
          } },
          { clave: 'estado', titulo: 'Situación', render: (t) => <Insignia className={ESTADOS_TRABAJADOR[t.estado]?.c}>{ESTADOS_TRABAJADOR[t.estado]?.t}</Insignia> },
          { clave: 'exp', titulo: 'Exp.', oculta: 'lg', className: 'text-center', render: (t) => t.expedientes },
          { clave: 'acc', titulo: '', render: (t) => (
            <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
              {puede('escribir') && <Boton tam="sm" variante="fantasma" title="Editar" onClick={() => abrir(t.id)}><Pencil className="size-4" /></Boton>}
              {puede('eliminar') && <Boton tam="sm" variante="fantasma" title="Eliminar" onClick={() => eliminar(t)}><Trash2 className="size-4 text-red-600" /></Boton>}
            </div>) },
        ]} />
        <Paginador pagina={pagina} total={data.total} porPagina={50} onPagina={setPagina} />
      </>}
      <ModalTrabajador abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} trabajador={editar ?? undefined} empresaId={empresaId} />
    </div>
  );
}
