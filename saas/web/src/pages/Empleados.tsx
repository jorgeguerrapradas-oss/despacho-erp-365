import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, Unlock } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ROLES, fFechaHora } from '../lib/formato';
import { Boton, Cabecera, Cargando, Insignia, Tabla, Tarjeta, useAviso } from '../components/ui';
import { ModalFormulario } from '../components/Formulario';

const PERMISOS_ROL: Record<string, string> = {
  admin: 'Acceso total, usuarios, configuración, auditoría y RGPD',
  director: 'Todos los departamentos, facturación, informes y auditoría',
  responsable: 'Su departamento completo, facturación e informes',
  empleado: 'Sus expedientes y los de su departamento; facturación',
  consulta: 'Solo lectura de su departamento',
};

export default function Empleados() {
  const { puede, usuario } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [editar, setEditar] = useState<any>(undefined);
  const { data = [], isLoading } = useQuery({ queryKey: ['usuarios'], queryFn: () => api.get<any[]>('/usuarios') });
  const gestionar = puede('gestionar_usuarios');
  const desbloquear = async (u: any) => { try { await api.post(`/usuarios/${u.id}/desbloquear`); aviso.ok('Usuario desbloqueado'); void qc.invalidateQueries({ queryKey: ['usuarios'] }); } catch (e) { aviso.error(e); } };
  return (
    <div>
      <Cabecera titulo="Empleados" subtitulo="Equipo del despacho, perfiles de acceso y carga de trabajo"
        acciones={gestionar && <Boton icono={<Plus className="size-4" />} onClick={() => setEditar(null)}>Nuevo empleado</Boton>} />
      <Tarjeta>
        {isLoading ? <Cargando /> : <Tabla filas={data} onFila={gestionar ? setEditar : undefined} columnas={[
          { clave: 'nombre', titulo: 'Empleado', render: (u) => <div className={u.activo ? '' : 'opacity-50'}><div className="font-medium">{u.nombre}{u.id === usuario?.id && <span className="text-xs text-slate-400"> (yo)</span>}</div><div className="text-xs text-slate-500">{u.email}</div></div> },
          { clave: 'cargo', titulo: 'Cargo', oculta: 'md' },
          { clave: 'departamento', titulo: 'Departamento', oculta: 'sm', render: (u) => u.departamento ? <Insignia color={u.departamento_color}>{u.departamento}</Insignia> : <span className="text-xs text-slate-500">Todos</span> },
          { clave: 'rol', titulo: 'Perfil', render: (u) => <span className="text-xs" title={PERMISOS_ROL[u.rol]}>{ROLES[u.rol]}</span> },
          { clave: 'exp', titulo: 'Expedientes abiertos', className: 'text-center', render: (u) => <button className="text-marca-700 hover:underline" onClick={(e) => { e.stopPropagation(); nav(`/expedientes?responsable_id=${u.id}&situacion=abiertos`); }}>{u.expedientes_abiertos}</button> },
          { clave: 'tareas', titulo: 'Tareas pendientes', className: 'text-center', render: (u) => u.tareas_pendientes },
          { clave: 'acceso', titulo: 'Último acceso', oculta: 'lg', render: (u) => <span className="text-xs">{fFechaHora(u.ultimo_acceso) || 'Nunca'}</span> },
          { clave: 'estado', titulo: '', render: (u) => <div className="flex items-center gap-1">
            {!u.activo && <Insignia className="bg-slate-200 text-slate-600">Inactivo</Insignia>}
            {u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date() && <><Insignia className="bg-red-100 text-red-700"><Lock className="size-3" />Bloqueado</Insignia>
              {gestionar && <Boton tam="sm" variante="fantasma" title="Desbloquear" onClick={(e) => { e.stopPropagation(); void desbloquear(u); }}><Unlock className="size-3.5" /></Boton>}</>}
          </div> },
        ]} />}
      </Tarjeta>
      <Tarjeta className="mt-4" titulo="Perfiles de acceso">
        <dl className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-5">{Object.entries(PERMISOS_ROL).map(([k, v]) => <div key={k}><dt className="font-semibold">{ROLES[k]}</dt><dd className="text-xs text-slate-600">{v}</dd></div>)}</dl>
        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Principio de minimización y control de acceso por perfiles (arts. 5.1.c, 25 y 32 RGPD). Los expedientes marcados como restringidos solo son visibles para su responsable, colaboradores, dirección y administración.</p>
      </Tarjeta>
      <ModalFormulario abierto={editar !== undefined} onCerrar={() => setEditar(undefined)} titulo={editar ? `Editar · ${editar.nombre}` : 'Nuevo empleado'}
        inicial={editar ? { ...editar, password: '' } : { rol: 'empleado', activo: true }}
        campos={[
          { nombre: 'nombre', etiqueta: 'Nombre y apellidos', requerido: true, ancho: 2 }, { nombre: 'email', etiqueta: 'Usuario (correo electrónico)', tipo: 'email', requerido: true, ancho: 1 },
          { nombre: 'cargo', etiqueta: 'Cargo', ancho: 1 }, { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'departamento', ancho: 1, vacio: 'Todos (dirección)' },
          { nombre: 'rol', etiqueta: 'Perfil de permisos', tipo: 'select', requerido: true, ancho: 1, opciones: Object.entries(ROLES) },
          { nombre: 'password', etiqueta: editar ? 'Nueva contraseña (vacío = no cambiar)' : 'Contraseña inicial', tipo: 'text', requerido: !editar, ancho: 2, ayuda: 'Mínimo 10 caracteres con mayúsculas, minúsculas y números. Se pedirá cambiarla en el primer acceso.' },
          { nombre: 'activo', etiqueta: 'Activo', tipo: 'checkbox', ancho: 1 },
        ]}
        onGuardar={async (v) => {
          const d: any = { nombre: v.nombre, email: v.email, cargo: v.cargo, departamento_id: v.departamento_id, rol: v.rol, activo: !!v.activo };
          if (v.password) d.password = v.password;
          if (editar) await api.put(`/usuarios/${editar.id}`, d); else await api.post('/usuarios', d);
          aviso.ok('Empleado guardado'); void qc.invalidateQueries();
        }} />
    </div>
  );
}
