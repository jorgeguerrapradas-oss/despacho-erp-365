import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Boton, Campo, ErrorCaja, Input } from '../components/ui';

export default function Login() {
  const { login, motivoSalida } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [cargando, setCargando] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setCargando(true); setError(null);
    try { await login(email, password); } catch (err) { setError(err); } finally { setCargando(false); }
  };
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-marca-800 via-marca-700 to-marca-500 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-marca-700 text-lg font-bold text-white">D</span>
          <div><h1 className="text-xl font-bold text-slate-900">Gestión integral del despacho</h1><p className="text-sm text-slate-500">Asesoría laboral, fiscal, administrativa y tráfico</p></div>
        </div>
        {motivoSalida && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{motivoSalida}</div>}
        <form onSubmit={enviar} className="space-y-4">
          <Campo etiqueta="Correo electrónico"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Campo>
          <Campo etiqueta="Contraseña"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Campo>
          <ErrorCaja error={error} />
          <Boton type="submit" cargando={cargando} className="w-full">Iniciar sesión</Boton>
        </form>
        <p className="mt-6 flex gap-2 text-xs leading-relaxed text-slate-500"><ShieldCheck className="size-4 shrink-0" />
          Acceso restringido al personal del despacho. Los accesos quedan registrados (art. 32 RGPD). Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.</p>
      </div>
    </div>
  );
}
