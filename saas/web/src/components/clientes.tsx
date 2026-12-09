import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ESTADOS_CLIENTE, TIPOS_CLIENTE } from '../lib/formato';
import { useAviso } from './ui';
import { ModalFormulario, type DefCampo } from './Formulario';

export const PROVINCIAS = ['A Coruña', 'Álava', 'Albacete', 'Alicante', 'Almería', 'Asturias', 'Ávila', 'Badajoz', 'Barcelona', 'Burgos', 'Cáceres', 'Cádiz', 'Cantabria',
  'Castellón', 'Ceuta', 'Ciudad Real', 'Córdoba', 'Cuenca', 'Girona', 'Granada', 'Guadalajara', 'Gipuzkoa', 'Huelva', 'Huesca', 'Illes Balears', 'Jaén', 'La Rioja',
  'Las Palmas', 'León', 'Lleida', 'Lugo', 'Madrid', 'Málaga', 'Melilla', 'Murcia', 'Navarra', 'Ourense', 'Palencia', 'Pontevedra', 'Salamanca', 'Santa Cruz de Tenerife',
  'Segovia', 'Sevilla', 'Soria', 'Tarragona', 'Teruel', 'Toledo', 'Valencia', 'Valladolid', 'Bizkaia', 'Zamora', 'Zaragoza'];

export function camposCliente(verBanco: boolean): DefCampo[] {
  return [
    { nombre: 's1', etiqueta: 'Identificación', tipo: 'seccion' },
    { nombre: 'tipo', etiqueta: 'Tipo de cliente', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(TIPOS_CLIENTE) },
    { nombre: 'nombre', etiqueta: 'Nombre o razón social', requerido: true, ancho: 2 },
    { nombre: 'nif', etiqueta: 'DNI / NIE / CIF', ancho: 1, ayuda: 'Se valida la letra o dígito de control', placeholder: '12345678Z' },
    { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(ESTADOS_CLIENTE).filter(([k]) => k !== 'bloqueado').map(([k, v]) => [k, v.t]) },
    { nombre: 'fecha_alta', etiqueta: 'Fecha de alta', tipo: 'date', ancho: 1 },
    { nombre: 's2', etiqueta: 'Domicilio y contacto', tipo: 'seccion' },
    { nombre: 'direccion', etiqueta: 'Dirección', ancho: 3 },
    { nombre: 'codigo_postal', etiqueta: 'Código postal', ancho: 1 },
    { nombre: 'localidad', etiqueta: 'Localidad', ancho: 1 },
    { nombre: 'provincia', etiqueta: 'Provincia', tipo: 'select', ancho: 1, opciones: PROVINCIAS.map((p) => [p, p]) },
    { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', ancho: 1 },
    { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email', ancho: 1 },
    { nombre: 'persona_contacto', etiqueta: 'Persona de contacto', ancho: 1 },
    ...(verBanco ? [
      { nombre: 's3', etiqueta: 'Datos bancarios (se guardan cifrados)', tipo: 'seccion' as const },
      { nombre: 'iban', etiqueta: 'IBAN', ancho: 2 as const, placeholder: 'ES91 2100 0418 4502 0005 1332', ayuda: 'Se comprueban los dígitos de control (ISO 13616)' },
      { nombre: 'titular_cuenta', etiqueta: 'Titular de la cuenta', ancho: 1 as const },
    ] : []),
    { nombre: 's4', etiqueta: 'Uso interno', tipo: 'seccion' },
    { nombre: 'observaciones', etiqueta: 'Observaciones internas', tipo: 'textarea', ancho: 3 },
  ];
}

export function ModalCliente({ abierto, onCerrar, cliente }: { abierto: boolean; onCerrar: () => void; cliente?: any }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const aviso = useAviso();
  const verBanco = puede('ver_datos_bancarios');
  const inicial = cliente
    ? Object.fromEntries(['tipo', 'nombre', 'nif', 'estado', 'fecha_alta', 'direccion', 'codigo_postal', 'localidad', 'provincia', 'telefono', 'email', 'persona_contacto', 'iban', 'titular_cuenta', 'observaciones']
      .map((k) => [k, cliente[k] ?? '']))
    : { tipo: 'particular', estado: 'activo' };
  return (
    <ModalFormulario abierto={abierto} onCerrar={onCerrar} titulo={cliente ? `Editar ${cliente.codigo}` : 'Nuevo cliente'} ancho="max-w-3xl"
      campos={camposCliente(verBanco)} inicial={inicial} textoGuardar={cliente ? 'Guardar cambios' : 'Crear cliente'}
      onGuardar={async (v) => {
        const datos = { ...v };
        if (!verBanco) { delete datos.iban; delete datos.titular_cuenta; }
        if (cliente && verBanco && (datos.iban ?? '') === (cliente.iban ?? '')) delete datos.iban;
        if (cliente) { await api.put(`/clientes/${cliente.id}`, datos); aviso.ok('Cliente actualizado'); }
        else { const r = await api.post('/clientes', datos); aviso.ok(`Cliente ${r.codigo} creado`); nav(`/clientes/${r.id}`); }
        void qc.invalidateQueries();
      }} />
  );
}
