export function fFecha(v?: string | null): string {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return v;
  if (v.length > 10) {
    const d = new Date(v);
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' });
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
}
export function fFechaHora(v?: string | null): string {
  if (!v) return '';
  const d = new Date(v);
  return d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
}
export const fEur = (v?: number | string | null) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(v ?? 0));
export const fNum = (v?: number | string | null, d = 0) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v ?? 0));
export const fBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);

export const hoyISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const sumarDias = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const diasHasta = (iso?: string | null) => (iso ? Math.round((Date.parse(iso.slice(0, 10) + 'T12:00:00Z') - Date.parse(hoyISO() + 'T12:00:00Z')) / 86400000) : null);

export const ESTADOS_EXPEDIENTE: Record<string, { t: string; c: string }> = {
  nuevo: { t: 'Nuevo', c: 'bg-sky-100 text-sky-800' },
  en_preparacion: { t: 'En preparación', c: 'bg-indigo-100 text-indigo-800' },
  pendiente_documentacion: { t: 'Pendiente de documentación', c: 'bg-amber-100 text-amber-800' },
  presentado: { t: 'Presentado', c: 'bg-violet-100 text-violet-800' },
  en_tramitacion: { t: 'En tramitación', c: 'bg-blue-100 text-blue-800' },
  subsanacion: { t: 'Subsanación', c: 'bg-orange-100 text-orange-800' },
  resuelto: { t: 'Resuelto', c: 'bg-teal-100 text-teal-800' },
  finalizado: { t: 'Finalizado', c: 'bg-emerald-100 text-emerald-800' },
  archivado: { t: 'Archivado', c: 'bg-slate-200 text-slate-700' },
  bloqueado: { t: 'Bloqueado', c: 'bg-red-100 text-red-800' },
};
export const PRIORIDADES: Record<string, { t: string; c: string }> = {
  baja: { t: 'Baja', c: 'bg-slate-100 text-slate-600' },
  media: { t: 'Media', c: 'bg-blue-50 text-blue-700' },
  alta: { t: 'Alta', c: 'bg-amber-100 text-amber-800' },
  urgente: { t: 'Urgente', c: 'bg-red-600 text-white' },
};
export const ESTADOS_TAREA: Record<string, { t: string; c: string }> = {
  pendiente: { t: 'Pendiente', c: 'bg-slate-100 text-slate-700' },
  en_curso: { t: 'En curso', c: 'bg-blue-100 text-blue-800' },
  en_revision: { t: 'En revisión', c: 'bg-violet-100 text-violet-800' },
  completada: { t: 'Completada', c: 'bg-emerald-100 text-emerald-800' },
};
export const ESTADOS_FACTURA: Record<string, { t: string; c: string }> = {
  borrador: { t: 'Borrador', c: 'bg-slate-100 text-slate-700' },
  emitida: { t: 'Emitida', c: 'bg-blue-100 text-blue-800' },
  cobro_parcial: { t: 'Cobro parcial', c: 'bg-amber-100 text-amber-800' },
  cobrada: { t: 'Cobrada', c: 'bg-emerald-100 text-emerald-800' },
  impagada: { t: 'Impagada', c: 'bg-red-100 text-red-800' },
  rectificada: { t: 'Rectificada', c: 'bg-slate-200 text-slate-600 line-through' },
};
export const ESTADOS_CLIENTE: Record<string, { t: string; c: string }> = {
  activo: { t: 'Activo', c: 'bg-emerald-100 text-emerald-800' },
  inactivo: { t: 'Inactivo', c: 'bg-slate-200 text-slate-700' },
  potencial: { t: 'Potencial', c: 'bg-sky-100 text-sky-800' },
  bloqueado: { t: 'Bloqueado (RGPD)', c: 'bg-red-100 text-red-800' },
};
export const ESTADOS_PRESENTACION: Record<string, { t: string; c: string }> = {
  pendiente_documentacion: { t: 'Pendiente de documentación', c: 'bg-amber-100 text-amber-800' },
  documentacion_recibida: { t: 'Documentación recibida', c: 'bg-sky-100 text-sky-800' },
  revisada: { t: 'Revisada', c: 'bg-indigo-100 text-indigo-800' },
  presentada: { t: 'Presentada', c: 'bg-emerald-100 text-emerald-800' },
  no_procede: { t: 'No procede', c: 'bg-slate-200 text-slate-600' },
};
export const TIPOS_CLIENTE: Record<string, string> = { particular: 'Particular', autonomo: 'Autónomo', empresa: 'Empresa', entidad: 'Entidad' };
export const TIPOS_COMUNICACION: Record<string, string> = {
  llamada: 'Llamada', email: 'Correo electrónico', reunion: 'Reunión', mensaje: 'Mensaje', solicitud_documentacion: 'Solicitud de documentación',
  aviso: 'Aviso enviado', notificacion_administracion: 'Notificación de la Administración',
};
export const TIPOS_VENCIMIENTO: Record<string, { t: string; c: string }> = {
  fiscal: { t: 'Fiscal', c: '#059669' }, laboral: { t: 'Laboral', c: '#2563eb' }, contrato: { t: 'Fin de contrato', c: '#7c3aed' },
  administrativo: { t: 'Plazo administrativo', c: '#d97706' }, subsanacion: { t: 'Subsanación', c: '#ea580c' }, expediente: { t: 'Vencimiento de expediente', c: '#0f766e' },
  itv: { t: 'ITV', c: '#dc2626' }, cita: { t: 'Cita', c: '#db2777' }, tarea: { t: 'Tarea', c: '#475569' }, otro: { t: 'Otro', c: '#64748b' },
};
export const TIPOS_DOCUMENTO: Record<string, string> = {
  dni_nie: 'DNI / NIE', escritura: 'Escritura', contrato: 'Contrato', nomina: 'Nómina', modelo_tributario: 'Modelo tributario', justificante_presentacion: 'Justificante de presentación',
  notificacion: 'Notificación', requerimiento: 'Requerimiento', resolucion: 'Resolución', factura: 'Factura', certificado: 'Certificado', poder_representacion: 'Poder de representación',
  permiso_circulacion: 'Permiso de circulación', ficha_tecnica: 'Ficha técnica', informe: 'Informe', solicitud: 'Solicitud', recurso: 'Recurso', plantilla: 'Plantilla', otro: 'Otro',
};
export const ROLES: Record<string, string> = { admin: 'Administrador', director: 'Director del despacho', responsable: 'Responsable de departamento', empleado: 'Empleado', consulta: 'Usuario de consulta' };
export const etiqueta = (s?: string | null) => (s ? s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');
