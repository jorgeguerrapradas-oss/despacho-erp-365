import PDFDocument from 'pdfkit';
import type { Writable } from 'node:stream';
import { etiqueta, fEur, fFecha, fNum } from './formato.js';

const AZUL = '#1e3a5f';
const GRIS = '#6b7280';

function nuevo(out: Writable, titulo: string) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: titulo, Producer: 'Despacho SaaS' }, bufferPages: true });
  doc.pipe(out);
  return doc;
}

function pie(doc: PDFKit.PDFDocument, texto: string) {
  const r = doc.bufferedPageRange();
  for (let i = r.start; i < r.start + r.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 36;
    doc.fontSize(7).fillColor(GRIS).text(`${texto} · Página ${i + 1} de ${r.count}`, 48, y, { width: doc.page.width - 96, align: 'center', lineBreak: false });
  }
}

function seccion(doc: PDFKit.PDFDocument, t: string) {
  if (doc.y > doc.page.height - 120) doc.addPage();
  doc.moveDown(0.8).fontSize(11).fillColor(AZUL).font('Helvetica-Bold').text(t.toUpperCase());
  doc.moveTo(48, doc.y + 2).lineTo(doc.page.width - 48, doc.y + 2).strokeColor('#cbd5e1').stroke();
  doc.moveDown(0.4).font('Helvetica').fontSize(9).fillColor('#111827');
}

function campos(doc: PDFKit.PDFDocument, pares: [string, unknown][]) {
  const ancho = (doc.page.width - 96) / 2;
  let col = 0; let yFila = doc.y;
  for (const [k, v] of pares) {
    if (v == null || v === '') continue;
    const x = 48 + col * ancho;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(GRIS).text(k, x, yFila, { width: ancho - 8 });
    doc.font('Helvetica').fontSize(9).fillColor('#111827').text(String(v), x, doc.y, { width: ancho - 8 });
    if (col === 1) { yFila = doc.y + 4; col = 0; } else { col = 1; }
    if (col === 1) doc.y = yFila; // misma fila
  }
  doc.x = 48; doc.y = Math.max(doc.y, yFila) + 6;
}

export function tabla(doc: PDFKit.PDFDocument, cab: string[], filas: unknown[][], anchos?: number[]) {
  const total = doc.page.width - 96;
  const w = anchos ?? cab.map(() => total / cab.length);
  const pintarCab = () => {
    let x = 48; const y = doc.y;
    doc.rect(48, y - 2, total, 14).fill('#e2e8f0');
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(8);
    cab.forEach((c, i) => { doc.text(c, x + 2, y, { width: w[i] - 4, lineBreak: false, ellipsis: true }); x += w[i]; });
    doc.y = y + 14; doc.font('Helvetica').fontSize(8);
  };
  pintarCab();
  for (const f of filas) {
    const alto = Math.max(...f.map((v, i) => doc.heightOfString(String(v ?? ''), { width: w[i] - 4 }))) + 4;
    if (doc.y + alto > doc.page.height - 60) { doc.addPage(); pintarCab(); }
    let x = 48; const y = doc.y;
    f.forEach((v, i) => { doc.fillColor('#111827').text(String(v ?? ''), x + 2, y + 1, { width: w[i] - 4 }); x += w[i]; });
    doc.y = y + alto;
    doc.moveTo(48, doc.y).lineTo(48 + total, doc.y).strokeColor('#f1f5f9').stroke();
  }
  doc.x = 48; doc.moveDown(0.5);
}

export function pdfExpediente(out: Writable, d: { e: any; historial: any[]; docs: any[]; reqs: any[]; tareas: any[]; colaboradores: any[] }) {
  const { e } = d;
  const doc = nuevo(out, `Expediente ${e.numero}`);
  doc.rect(0, 0, doc.page.width, 70).fill(e.departamento_color || AZUL);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text(`Expediente ${e.numero}`, 48, 22);
  doc.font('Helvetica').fontSize(10).text(`${e.departamento} · ${etiqueta(e.estado)} · Prioridad ${e.prioridad}`, 48, 46);
  doc.fillColor('#111827').y = 90;
  doc.font('Helvetica-Bold').fontSize(13).text(e.asunto);
  seccion(doc, 'Datos generales');
  campos(doc, [
    ['Cliente', `${e.cliente} (${e.cliente_codigo})`], ['NIF', e.cliente_nif], ['Tipo de trámite', e.tipo_tramite],
    ['Responsable', e.responsable], ['Colaboradores', d.colaboradores.map((c) => c.nombre).join(', ')],
    ['Fecha de apertura', fFecha(e.fecha_apertura)], ['Fecha límite', fFecha(e.fecha_limite)], ['Fecha de finalización', fFecha(e.fecha_finalizacion)],
    ['Coste / suplidos', fEur(e.coste)], ['Honorarios', fEur(e.honorarios)],
    ['Administración', e.administracion], ['Organismo', e.organismo], ['Nº de registro', e.numero_registro],
    ['Fecha de presentación', fFecha(e.fecha_presentacion)], ['Plazo de resolución', e.plazo_resolucion_dias ? `${e.plazo_resolucion_dias} días` : null],
    ['Fecha de notificación', fFecha(e.fecha_notificacion)], ['Modelo', e.modelo_tributario], ['Ejercicio / periodo', e.ejercicio ? `${e.ejercicio} ${e.periodo ?? ''}` : null],
    ['Vehículo', e.vehiculo_matricula], ['Trabajador', e.trabajador],
  ]);
  if (e.descripcion) { seccion(doc, 'Descripción'); doc.text(e.descripcion); }
  if (e.proximas_acciones) { seccion(doc, 'Próximas acciones'); doc.text(e.proximas_acciones); }
  if (e.notas_internas) { seccion(doc, 'Notas internas'); doc.text(e.notas_internas); }
  if (d.reqs.length) { seccion(doc, 'Documentación requerida'); tabla(doc, ['Documento', 'Estado'], d.reqs.map((r) => [r.nombre, etiqueta(r.estado)]), [360, 139]); }
  if (d.docs.length) { seccion(doc, 'Documentos incorporados'); tabla(doc, ['Documento', 'Tipo', 'Versión', 'Fecha'], d.docs.map((r) => [r.nombre, etiqueta(r.tipo_documento), `v${r.version}`, fFecha(r.created_at)]), [230, 100, 50, 119]); }
  if (d.tareas.length) { seccion(doc, 'Tareas'); tabla(doc, ['Tarea', 'Responsable', 'Fecha límite', 'Estado'], d.tareas.map((t) => [t.titulo, t.responsable, fFecha(t.fecha_limite), etiqueta(t.estado)]), [220, 110, 80, 89]); }
  seccion(doc, 'Histórico de actuaciones');
  tabla(doc, ['Fecha', 'Usuario', 'Actuación'], d.historial.map((h) => [fFecha(h.fecha), h.usuario ?? 'Sistema', h.descripcion]), [95, 90, 314]);
  pie(doc, `Expediente ${e.numero} · Documento confidencial · Generado el ${fFecha(new Date())}`);
  doc.end();
}

export function pdfFactura(out: Writable, f: any, lineas: any[], emisor: any) {
  const titulo = f.tipo === 'rectificativa' ? 'FACTURA RECTIFICATIVA' : f.numero_completo ? 'FACTURA' : 'BORRADOR DE FACTURA (sin validez)';
  const doc = nuevo(out, `${titulo} ${f.numero_completo ?? ''}`);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(AZUL).text(emisor?.nombre ?? 'Despacho', 48, 48);
  doc.font('Helvetica').fontSize(9).fillColor('#111827')
    .text(`NIF: ${emisor?.nif ?? ''}`).text(emisor?.direccion ?? '').text(`${emisor?.codigo_postal ?? ''} ${emisor?.localidad ?? ''} ${emisor?.provincia ? `(${emisor.provincia})` : ''}`)
    .text([emisor?.telefono, emisor?.email].filter(Boolean).join(' · '));
  doc.font('Helvetica-Bold').fontSize(14).fillColor(f.numero_completo ? AZUL : '#b91c1c').text(titulo, 330, 48, { width: 217, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#111827')
    .text(`Nº: ${f.numero_completo ?? '—'}`, 330, doc.y, { width: 217, align: 'right' })
    .text(`Fecha de expedición: ${fFecha(f.fecha_emision) || '—'}`, { width: 217, align: 'right' });
  if (f.fecha_operacion && f.fecha_operacion !== f.fecha_emision) doc.text(`Fecha de operación: ${fFecha(f.fecha_operacion)}`, { width: 217, align: 'right' });
  if (f.fecha_vencimiento) doc.text(`Vencimiento: ${fFecha(f.fecha_vencimiento)}`, { width: 217, align: 'right' });
  const c = f.cliente_snapshot ?? f;
  doc.y = 140; doc.x = 48;
  doc.rect(48, 135, doc.page.width - 96, 64).strokeColor('#cbd5e1').stroke();
  doc.font('Helvetica-Bold').fontSize(8).fillColor(GRIS).text('CLIENTE', 56, 141);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827').text(c.nombre ?? f.cliente, 56);
  doc.font('Helvetica').fontSize(9).text(`NIF: ${c.nif ?? ''}`, 56).text(`${c.direccion ?? ''} ${c.codigo_postal ?? ''} ${c.localidad ?? ''} ${c.provincia ? `(${c.provincia})` : ''}`, 56);
  doc.y = 210; doc.x = 48;
  if (f.tipo === 'rectificativa') doc.fontSize(9).text(`Rectifica la factura ${f.rectificada_numero ?? ''}. Motivo: ${f.motivo_rectificacion ?? ''} (art. 15 RD 1619/2012)`).moveDown(0.5);
  tabla(doc, ['Descripción', 'Cant.', 'Precio', 'Dto.', 'IVA', 'Importe'],
    lineas.map((l) => [l.descripcion + (l.es_suplido ? ' (suplido)' : ''), fNum(l.cantidad, 2), fEur(l.precio), l.descuento_pct ? `${fNum(l.descuento_pct, 0)} %` : '',
      l.es_suplido ? '—' : `${fNum(l.iva_pct, 0)} %`, fEur(l.cantidad * l.precio * (1 - l.descuento_pct / 100))]),
    [215, 45, 65, 40, 45, 89]);
  // Desglose por tipo de IVA (art. 6.2.c RD 1619/2012)
  const grupos = new Map<number, number>();
  for (const l of lineas.filter((x) => !x.es_suplido)) grupos.set(Number(l.iva_pct), (grupos.get(Number(l.iva_pct)) ?? 0) + l.cantidad * l.precio * (1 - l.descuento_pct / 100));
  doc.moveDown(0.5);
  const xr = 330; const w = doc.page.width - 48 - xr;
  const linea = (k: string, v: string, neg = false) => { doc.font(neg ? 'Helvetica-Bold' : 'Helvetica').fontSize(neg ? 11 : 9).text(k, xr, doc.y, { width: w / 2, continued: false }); doc.moveUp().text(v, xr + w / 2, doc.y, { width: w / 2, align: 'right' }); };
  for (const [pct, base] of grupos) { linea(`Base imponible ${fNum(pct, 0)} %`, fEur(base)); linea(`Cuota IVA ${fNum(pct, 0)} %`, fEur(Math.round(base * pct) / 100)); }
  if (f.retencion) linea(`Retención IRPF ${fNum(f.retencion_pct, 0)} %`, `-${fEur(f.retencion)}`);
  if (f.suplidos) linea('Suplidos', fEur(f.suplidos));
  doc.moveDown(0.3); linea('TOTAL', fEur(f.total), true);
  doc.x = 48; doc.moveDown(2).font('Helvetica').fontSize(8).fillColor(GRIS);
  if (f.suplidos) doc.text('Los suplidos son cantidades pagadas en nombre y por cuenta del cliente y no integran la base imponible (art. 78.Tres.3.º Ley 37/1992 del IVA).');
  if (f.retencion) doc.text('Retención practicada conforme al art. 101.5 Ley 35/2006 del IRPF y art. 95 RD 439/2007.');
  if (f.forma_pago) doc.text(`Forma de pago: ${f.forma_pago}${emisor?.iban ? ` · IBAN: ${emisor.iban}` : ''}`);
  doc.moveDown(0.5).text('Sus datos se tratan para la gestión de la relación profesional y el cumplimiento de obligaciones legales (art. 6.1.b y 6.1.c RGPD). Puede ejercer sus derechos dirigiéndose al despacho.');
  if (f.huella) doc.moveDown(0.5).fontSize(6).text(`Huella del registro: ${f.huella}`);
  pie(doc, `${emisor?.nombre ?? ''} · ${f.numero_completo ?? 'Borrador'}`);
  doc.end();
}

export function pdfInforme(out: Writable, titulo: string, subtitulo: string, columnas: { clave: string; titulo: string; tipo?: string }[], filas: any[]) {
  const doc = nuevo(out, titulo);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(AZUL).text(titulo);
  doc.font('Helvetica').fontSize(9).fillColor(GRIS).text(subtitulo).moveDown();
  const fmt = (v: unknown, t?: string) => (t === 'eur' ? fEur(v) : t === 'fecha' ? fFecha(v) : t === 'num' ? fNum(v, 0) : t === 'dec' ? fNum(v, 1) : v == null ? '' : etiqueta(v));
  tabla(doc, columnas.map((c) => c.titulo), filas.map((f) => columnas.map((c) => fmt(f[c.clave], c.tipo))));
  pie(doc, `${titulo} · Generado el ${fFecha(new Date())}`);
  doc.end();
}
