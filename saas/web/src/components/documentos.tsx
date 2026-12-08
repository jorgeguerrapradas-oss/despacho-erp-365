import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileText, History, Lock, Pencil, Trash2, Upload, AlertTriangle } from 'lucide-react';
import { api, blobUrl, descargar, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { TIPOS_DOCUMENTO, diasHasta, fBytes, fFecha, fFechaHora } from '../lib/formato';
import { Boton, Campo, Cargando, Dep, ErrorCaja, Input, Insignia, Modal, Paginador, Select, Tabla, Textarea, useAviso, useConfirmar } from './ui';
import { SelectorCliente, SelectorExpediente } from './selectores';

export function ModalSubida({ abierto, onCerrar, contexto = {}, requerido }: { abierto: boolean; onCerrar: () => void; contexto?: Record<string, any>; requerido?: { id: number; nombre: string } }) {
  const [archivos, setArchivos] = useState<File[]>([]);
  const [m, setM] = useState<Record<string, any>>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const qc = useQueryClient();
  const aviso = useAviso();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (abierto) { setArchivos([]); setM({ tipo_documento: 'otro', ...contexto, nombre: requerido?.nombre ?? '' }); setError(null); } }, [abierto]); // eslint-disable-line
  const fijo = (k: string) => contexto[k] !== undefined;
  const enviar = async () => {
    if (!archivos.length) { setError(new Error('Seleccione al menos un archivo')); return; }
    const fd = new FormData();
    archivos.forEach((a) => fd.append('archivos', a));
    for (const [k, v] of Object.entries(m)) if (v !== undefined && v !== null && v !== '') fd.append(k, String(v));
    if (requerido) fd.append('requerido_id', String(requerido.id));
    setEnviando(true); setError(null);
    try {
      await api.post('/documentos', fd);
      aviso.ok(`${archivos.length} documento(s) incorporado(s)`);
      void qc.invalidateQueries();
      onCerrar();
    } catch (e) { setError(e); } finally { setEnviando(false); }
  };
  return (
    <Modal abierto={abierto} onCerrar={onCerrar} titulo={requerido ? `Aportar: ${requerido.nombre}` : 'Subir documentos'}
      pie={<><Boton variante="secundario" onClick={onCerrar}>Cancelar</Boton><Boton onClick={enviar} cargando={enviando} icono={<Upload className="size-4" />}>Subir</Boton></>}>
      <div className="space-y-3">
        <div onClick={() => ref.current?.click()} onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); setArchivos([...archivos, ...Array.from(e.dataTransfer.files)]); }}
          className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 hover:border-marca-500 hover:bg-marca-50/40">
          <Upload className="mx-auto mb-2 size-6" />Arrastre aquí los archivos o haga clic para seleccionarlos
          <p className="mt-1 text-xs">PDF, Word, Excel, imágenes, XML, ZIP… (máx. 25 MB por archivo)</p>
          <input ref={ref} type="file" multiple hidden onChange={(e) => setArchivos([...archivos, ...Array.from(e.target.files ?? [])])} />
        </div>
        {archivos.length > 0 && <ul className="space-y-1 text-sm">{archivos.map((a, i) => (
          <li key={i} className="flex items-center justify-between rounded bg-slate-50 px-2 py-1"><span className="truncate">{a.name} <span className="text-xs text-slate-500">({fBytes(a.size)})</span></span>
            <button className="text-slate-400 hover:text-red-600" onClick={() => setArchivos(archivos.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button></li>))}</ul>}
        <div className="grid gap-3 sm:grid-cols-2">
          {archivos.length <= 1 && <Campo etiqueta="Nombre del documento" className="sm:col-span-2"><Input value={m.nombre ?? ''} onChange={(e) => setM({ ...m, nombre: e.target.value })} placeholder="Por defecto, el nombre del archivo" /></Campo>}
          <Campo etiqueta="Tipo de documento"><Select value={m.tipo_documento} onChange={(e) => setM({ ...m, tipo_documento: e.target.value })} opciones={Object.entries(TIPOS_DOCUMENTO)} /></Campo>
          <Campo etiqueta="Fecha de caducidad"><Input type="date" value={m.fecha_caducidad ?? ''} onChange={(e) => setM({ ...m, fecha_caducidad: e.target.value })} /></Campo>
          {!fijo('expediente_id') && !fijo('vehiculo_id') && !fijo('trabajador_id') && !m.es_plantilla && <>
            {!fijo('cliente_id') && <Campo etiqueta="Cliente" className="sm:col-span-2"><SelectorCliente valor={m.cliente_id} onCambio={(v) => setM({ ...m, cliente_id: v, expediente_id: null })} /></Campo>}
            <Campo etiqueta="Expediente (opcional)" className="sm:col-span-2"><SelectorExpediente valor={m.expediente_id} clienteId={m.cliente_id} onCambio={(v) => setM({ ...m, expediente_id: v })} /></Campo>
          </>}
          <Campo etiqueta="Etiquetas (separadas por comas)" className="sm:col-span-2"><Input value={m.etiquetas ?? ''} onChange={(e) => setM({ ...m, etiquetas: e.target.value })} placeholder="original, firmado…" /></Campo>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-marca-700" checked={!!m.confidencial} onChange={(e) => setM({ ...m, confidencial: e.target.checked })} />Confidencial (solo responsables)</label>
          {!fijo('cliente_id') && !fijo('expediente_id') && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-marca-700" checked={!!m.es_plantilla} onChange={(e) => setM({ ...m, es_plantilla: e.target.checked })} />Es una plantilla documental</label>}
        </div>
        <ErrorCaja error={error} />
      </div>
    </Modal>
  );
}

export function VistaPrevia({ doc, onCerrar }: { doc: any | null; onCerrar: () => void }) {
  const [src, setSrc] = useState<{ url: string; tipo: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!doc) return;
    setSrc(null); setError(null);
    let url = '';
    blobUrl(`/documentos/${doc.id}/archivo?vista=true`).then((r) => { url = r.url; setSrc(r); }).catch(setError);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [doc]);
  const previsualizable = doc && /^(application\/pdf|image\/|text\/plain)/.test(doc.mime);
  return (
    <Modal abierto={!!doc} onCerrar={onCerrar} titulo={doc?.nombre} ancho="max-w-5xl"
      pie={<Boton variante="secundario" icono={<Download className="size-4" />} onClick={() => descargar(`/documentos/${doc.id}/archivo`)}>Descargar</Boton>}>
      <ErrorCaja error={error} />
      {!previsualizable && <p className="p-6 text-center text-sm text-slate-500">Este tipo de archivo no admite vista previa. Descárguelo para abrirlo.</p>}
      {previsualizable && !src && !error && <Cargando />}
      {src && src.tipo.startsWith('image/') && <img src={src.url} alt={doc.nombre} className="mx-auto max-h-[70vh]" />}
      {src && !src.tipo.startsWith('image/') && <iframe src={src.url} title={doc.nombre} className="h-[70vh] w-full rounded border" />}
    </Modal>
  );
}

function ModalVersiones({ doc, onCerrar }: { doc: any | null; onCerrar: () => void }) {
  const qc = useQueryClient();
  const aviso = useAviso();
  const { puede } = useAuth();
  const ref = useRef<HTMLInputElement>(null);
  const { data = [] } = useQuery({ queryKey: ['versiones', doc?.id], queryFn: () => api.get<any[]>(`/documentos/${doc.id}/versiones`), enabled: !!doc });
  const subir = async (f?: File) => {
    if (!f) return;
    const fd = new FormData(); fd.append('archivo', f);
    try { await api.post(`/documentos/${doc.id}/version`, fd); aviso.ok('Nueva versión incorporada'); void qc.invalidateQueries(); onCerrar(); } catch (e) { aviso.error(e); }
  };
  return (
    <Modal abierto={!!doc} onCerrar={onCerrar} titulo={`Versiones · ${doc?.nombre ?? ''}`}
      pie={puede('escribir') && <><input ref={ref} type="file" hidden onChange={(e) => subir(e.target.files?.[0])} /><Boton icono={<Upload className="size-4" />} onClick={() => ref.current?.click()}>Subir nueva versión</Boton></>}>
      <Tabla filas={data} columnas={[
        { clave: 'version', titulo: 'Versión', render: (v) => <b>v{v.version}{v.es_ultima && <Insignia className="ml-1 bg-emerald-100 text-emerald-800">vigente</Insignia>}</b> },
        { clave: 'nombre_archivo', titulo: 'Archivo' },
        { clave: 'created_at', titulo: 'Fecha', render: (v) => fFechaHora(v.created_at) },
        { clave: 'subido_por_nombre', titulo: 'Usuario' },
        { clave: 'sha256', titulo: 'Huella SHA-256', oculta: 'lg', render: (v) => <span className="font-mono text-[10px] text-slate-500">{v.sha256.slice(0, 16)}…</span> },
        { clave: 'd', titulo: '', render: (v) => <Boton tam="sm" variante="fantasma" onClick={() => descargar(`/documentos/${v.id}/archivo`)}><Download className="size-4" /></Boton> },
      ]} />
    </Modal>
  );
}

function ModalEditarDoc({ doc, onCerrar }: { doc: any | null; onCerrar: () => void }) {
  const [m, setM] = useState<any>({});
  const qc = useQueryClient();
  const aviso = useAviso();
  useEffect(() => { if (doc) setM({ nombre: doc.nombre, tipo_documento: doc.tipo_documento, etiquetas: (doc.etiquetas ?? []).join(', '), fecha_caducidad: doc.fecha_caducidad ?? '', confidencial: doc.confidencial, descripcion: doc.descripcion ?? '' }); }, [doc]);
  const guardar = async () => {
    try { await api.put(`/documentos/${doc.id}`, m); aviso.ok('Documento actualizado'); void qc.invalidateQueries(); onCerrar(); } catch (e) { aviso.error(e); }
  };
  return (
    <Modal abierto={!!doc} onCerrar={onCerrar} titulo="Editar documento" pie={<><Boton variante="secundario" onClick={onCerrar}>Cancelar</Boton><Boton onClick={guardar}>Guardar</Boton></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre" className="sm:col-span-2"><Input value={m.nombre ?? ''} onChange={(e) => setM({ ...m, nombre: e.target.value })} /></Campo>
        <Campo etiqueta="Tipo"><Select value={m.tipo_documento} onChange={(e) => setM({ ...m, tipo_documento: e.target.value })} opciones={Object.entries(TIPOS_DOCUMENTO)} /></Campo>
        <Campo etiqueta="Caducidad"><Input type="date" value={m.fecha_caducidad} onChange={(e) => setM({ ...m, fecha_caducidad: e.target.value })} /></Campo>
        <Campo etiqueta="Etiquetas" className="sm:col-span-2"><Input value={m.etiquetas} onChange={(e) => setM({ ...m, etiquetas: e.target.value })} /></Campo>
        <Campo etiqueta="Descripción" className="sm:col-span-2"><Textarea value={m.descripcion} onChange={(e) => setM({ ...m, descripcion: e.target.value })} /></Campo>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-marca-700" checked={!!m.confidencial} onChange={(e) => setM({ ...m, confidencial: e.target.checked })} />Confidencial</label>
      </div>
    </Modal>
  );
}

/** Listado documental reutilizable (cliente, expediente, vehículo, trabajador o gestor global). */
export function PanelDocumentos({ filtros = {}, contexto, ocultarSubir }: { filtros?: Record<string, any>; contexto?: Record<string, any>; ocultarSubir?: boolean }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [pagina, setPagina] = useState(1);
  const [subir, setSubir] = useState(false);
  const [ver, setVer] = useState<any>(null);
  const [versiones, setVersiones] = useState<any>(null);
  const [editar, setEditar] = useState<any>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ['documentos', filtros, pagina], queryFn: () => api.get<any>(`/documentos${qs({ ...filtros, pagina, por_pagina: 25 })}`) });
  const eliminar = async (d: any) => {
    if (!(await confirmar({ titulo: 'Eliminar documento', mensaje: `Se eliminará «${d.nombre}» y todas sus versiones. Esta acción queda registrada y no se puede deshacer.`, peligro: true, boton: 'Eliminar' }))) return;
    try { await api.del(`/documentos/${d.id}`); aviso.ok('Documento eliminado'); void qc.invalidateQueries(); } catch (e) { aviso.error(e); }
  };
  return (
    <div>
      {!ocultarSubir && puede('escribir') && <div className="flex justify-end p-3"><Boton icono={<Upload className="size-4" />} onClick={() => setSubir(true)}>Subir documentos</Boton></div>}
      {isLoading ? <Cargando /> : error ? <ErrorCaja error={error} /> : (
        <>
          <Tabla filas={data.datos} vacio="No hay documentos" columnas={[
            { clave: 'nombre', titulo: 'Documento', render: (d) => (
              <button className="flex items-start gap-2 text-left" onClick={() => setVer(d)}>
                <FileText className="mt-0.5 size-4 shrink-0 text-slate-400" />
                <span><span className="font-medium text-marca-700 hover:underline">{d.nombre}</span>{d.confidencial && <Lock className="ml-1 inline size-3 text-red-600" />}
                  <span className="block text-xs text-slate-500">{d.nombre_archivo} · {fBytes(d.tamano)}{d.version > 1 && ` · v${d.version}`}</span>
                  {d.etiquetas?.length > 0 && <span className="mt-0.5 flex flex-wrap gap-1">{d.etiquetas.map((t: string) => <Insignia key={t} className="bg-slate-100 text-slate-600">{t}</Insignia>)}</span>}</span>
              </button>) },
            { clave: 'tipo', titulo: 'Tipo', oculta: 'sm', render: (d) => <span className="text-xs">{TIPOS_DOCUMENTO[d.tipo_documento] ?? d.tipo_documento}</span> },
            { clave: 'cliente', titulo: 'Cliente / expediente', oculta: 'md', render: (d) => (
              <div className="text-xs"><div>{d.cliente ?? (d.es_plantilla ? 'Plantilla' : '—')}</div>{d.expediente_numero && <div className="flex items-center gap-1"><Dep codigo={d.departamento_codigo} color={d.departamento_color} />{d.expediente_numero}</div>}</div>) },
            { clave: 'caducidad', titulo: 'Caducidad', oculta: 'md', render: (d) => {
              const dd = diasHasta(d.fecha_caducidad);
              return d.fecha_caducidad ? <span className={dd! < 0 ? 'font-semibold text-red-700' : dd! <= 30 ? 'text-orange-600' : ''}>{dd! < 0 && <AlertTriangle className="mr-1 inline size-3" />}{fFecha(d.fecha_caducidad)}</span> : '—';
            } },
            { clave: 'created_at', titulo: 'Incorporado', oculta: 'lg', render: (d) => <span className="text-xs">{fFechaHora(d.created_at)}<br />{d.subido_por_nombre}</span> },
            { clave: 'acciones', titulo: '', render: (d) => (
              <div className="flex justify-end gap-0.5">
                <Boton tam="sm" variante="fantasma" title="Vista previa" onClick={() => setVer(d)}><Eye className="size-4" /></Boton>
                <Boton tam="sm" variante="fantasma" title="Descargar" onClick={() => descargar(`/documentos/${d.id}/archivo`).catch(aviso.error)}><Download className="size-4" /></Boton>
                <Boton tam="sm" variante="fantasma" title="Versiones" onClick={() => setVersiones(d)}><History className="size-4" /></Boton>
                {puede('escribir') && <Boton tam="sm" variante="fantasma" title="Editar" onClick={() => setEditar(d)}><Pencil className="size-4" /></Boton>}
                {puede('eliminar') && <Boton tam="sm" variante="fantasma" title="Eliminar" onClick={() => eliminar(d)}><Trash2 className="size-4 text-red-600" /></Boton>}
              </div>) },
          ]} />
          <Paginador pagina={pagina} total={data.total} porPagina={25} onPagina={setPagina} />
        </>
      )}
      <ModalSubida abierto={subir} onCerrar={() => setSubir(false)} contexto={contexto ?? filtros} />
      <VistaPrevia doc={ver} onCerrar={() => setVer(null)} />
      <ModalVersiones doc={versiones} onCerrar={() => setVersiones(null)} />
      <ModalEditarDoc doc={editar} onCerrar={() => setEditar(null)} />
    </div>
  );
}
