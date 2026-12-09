export class ApiError extends Error {
  constructor(public status: number, message: string, public campos?: { campo: string; mensaje: string }[]) { super(message); }
}

let onNoAutenticado: (() => void) | null = null;
export const registrarNoAutenticado = (fn: () => void) => { onNoAutenticado = fn; };

async function peticion<T>(metodo: string, url: string, cuerpo?: unknown): Promise<T> {
  const esForm = cuerpo instanceof FormData;
  const r = await fetch(`/api${url}`, {
    method: metodo,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'despacho', ...(cuerpo && !esForm ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo === undefined ? undefined : esForm ? (cuerpo as FormData) : JSON.stringify(cuerpo),
  });
  if (r.status === 401 && !url.startsWith('/auth/login')) onNoAutenticado?.();
  const tipo = r.headers.get('content-type') ?? '';
  const datos = tipo.includes('application/json') ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, datos?.error ?? `Error ${r.status}`, datos?.campos);
  return datos as T;
}

export const api = {
  get: <T = any>(url: string) => peticion<T>('GET', url),
  post: <T = any>(url: string, cuerpo?: unknown) => peticion<T>('POST', url, cuerpo ?? {}),
  put: <T = any>(url: string, cuerpo?: unknown) => peticion<T>('PUT', url, cuerpo ?? {}),
  del: <T = any>(url: string) => peticion<T>('DELETE', url),
};

/** Construye una query string omitiendo valores vacíos. */
export function qs(p: Record<string, unknown>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && v !== '' && v !== false) s.set(k, String(v));
  const t = s.toString();
  return t ? `?${t}` : '';
}

/** Descarga un archivo de la API (respeta la sesión). */
export async function descargar(url: string, nombrePorDefecto = 'archivo') {
  const r = await fetch(`/api${url}`, { credentials: 'same-origin' });
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    throw new ApiError(r.status, d?.error ?? 'No se pudo descargar el archivo');
  }
  const blob = await r.blob();
  const cd = r.headers.get('content-disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd) ?? /filename="([^"]+)"/.exec(cd);
  const nombre = m ? decodeURIComponent(m[1]) : nombrePorDefecto;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Obtiene un blob para vista previa. */
export async function blobUrl(url: string): Promise<{ url: string; tipo: string }> {
  const r = await fetch(`/api${url}`, { credentials: 'same-origin' });
  if (!r.ok) throw new ApiError(r.status, 'No se pudo cargar la vista previa');
  const b = await r.blob();
  return { url: URL.createObjectURL(b), tipo: b.type };
}
