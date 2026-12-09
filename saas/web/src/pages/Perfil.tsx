import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, LogOut, MonitorSmartphone } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ROLES, fFechaHora } from '../lib/formato';
import { Boton, Cabecera, Campo, ErrorCaja, Input, Insignia, Tabla, Tarjeta, useAviso } from '../components/ui';

export default function Perfil() {
  const { usuario, recargar } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const [p, setP] = useState({ actual: '', nueva: '', repetir: '' });
  const [error, setError] = useState<unknown>(null);
  const [guardando, setGuardando] = useState(false);
  const { data: sesiones = [] } = useQuery({ queryKey: ['mis-sesiones'], queryFn: () => api.get<any[]>('/auth/sesiones') });
  const cambiar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (p.nueva !== p.repetir) { setError(new Error('Las contraseñas nuevas no coinciden')); return; }
    setGuardando(true);
    try { await api.post('/auth/password', { actual: p.actual, nueva: p.nueva }); aviso.ok('Contraseña cambiada. Se han cerrado sus otras sesiones.'); setP({ actual: '', nueva: '', repetir: '' }); await recargar(); void qc.invalidateQueries({ queryKey: ['mis-sesiones'] }); }
    catch (er) { setError(er); } finally { setGuardando(false); }
  };
  const cerrar = async (s: any) => { try { await api.del(`/auth/sesiones/${s.id}`); aviso.ok('Sesión cerrada'); void qc.invalidateQueries({ queryKey: ['mis-sesiones'] }); } catch (e) { aviso.error(e); } };
  if (!usuario) return null;
  return (
    <div>
      <Cabecera titulo="Mi perfil y seguridad" subtitulo={`${usuario.nombre} · ${usuario.email}`} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Mis datos">
          <dl className="space-y-2 p-4 text-sm">
            <div><dt className="text-xs text-slate-500">Perfil</dt><dd>{ROLES[usuario.rol]}</dd></div>
            <div><dt className="text-xs text-slate-500">Departamento</dt><dd>{usuario.departamento?.nombre ?? 'Todos'}</dd></div>
            <div><dt className="text-xs text-slate-500">Cargo</dt><dd>{usuario.cargo ?? '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Cierre por inactividad</dt><dd>{usuario.inactividad_minutos} minutos</dd></div>
            <div><dt className="text-xs text-slate-500">Permisos</dt><dd className="flex flex-wrap gap-1">{usuario.permisos.map((x) => <Insignia key={x} className="bg-slate-100 text-slate-600">{x.replace(/_/g, ' ')}</Insignia>)}</dd></div>
          </dl>
        </Tarjeta>
        <Tarjeta titulo={<span className="flex items-center gap-1"><KeyRound className="size-4" />Cambiar contraseña</span>}>
          <form onSubmit={cambiar} className="space-y-3 p-4">
            <Campo etiqueta="Contraseña actual"><Input type="password" autoComplete="current-password" value={p.actual} onChange={(e) => setP({ ...p, actual: e.target.value })} required /></Campo>
            <Campo etiqueta="Nueva contraseña" ayuda="Mínimo 10 caracteres, con mayúsculas, minúsculas y números"><Input type="password" autoComplete="new-password" value={p.nueva} onChange={(e) => setP({ ...p, nueva: e.target.value })} required /></Campo>
            <Campo etiqueta="Repita la nueva contraseña"><Input type="password" autoComplete="new-password" value={p.repetir} onChange={(e) => setP({ ...p, repetir: e.target.value })} required /></Campo>
            <ErrorCaja error={error} />
            <Boton type="submit" cargando={guardando} className="w-full">Cambiar contraseña</Boton>
          </form>
        </Tarjeta>
        <Tarjeta titulo={<span className="flex items-center gap-1"><MonitorSmartphone className="size-4" />Sesiones abiertas</span>}>
          <Tabla filas={sesiones} columnas={[
            { clave: 'disp', titulo: 'Dispositivo', render: (s) => <div className="text-xs"><div className="max-w-[180px] truncate" title={s.user_agent}>{s.user_agent ?? '—'}</div><div className="text-slate-500">{s.ip} · {fFechaHora(s.ultima_actividad)}</div></div> },
            { clave: 'acc', titulo: '', render: (s) => s.actual ? <Insignia className="bg-emerald-100 text-emerald-800">Esta</Insignia> : <Boton tam="sm" variante="secundario" icono={<LogOut className="size-3.5" />} onClick={() => cerrar(s)}>Cerrar</Boton> },
          ]} />
        </Tarjeta>
      </div>
    </div>
  );
}
