import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { crearApp } from '../src/app.js';
import { pool, q1 } from '../src/db.js';

const app = crearApp();
const H = { 'X-Requested-With': 'despacho' };

async function login(email: string, password = 'Despacho2026!') {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/login').set(H).send({ email, password });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return agent;
}

let admin: ReturnType<typeof request.agent>;
let laboral2: ReturnType<typeof request.agent>;
let consulta: ReturnType<typeof request.agent>;

beforeAll(async () => {
  admin = await login('admin@despacho.demo');
  laboral2 = await login('laboral2@despacho.demo');
  consulta = await login('consulta@despacho.demo');
});
afterAll(async () => { await pool.end(); });

describe('Autenticación y seguridad', () => {
  it('rechaza credenciales incorrectas con mensaje genérico', async () => {
    const r = await request(app).post('/api/auth/login').set(H).send({ email: 'admin@despacho.demo', password: 'mala' });
    expect(r.status).toBe(401);
    expect(r.body.error).toMatch(/incorrectos/);
  });
  it('bloquea la cuenta tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').set(H).send({ email: 'trafico2@despacho.demo', password: 'x' });
    const r = await request(app).post('/api/auth/login').set(H).send({ email: 'trafico2@despacho.demo', password: 'Despacho2026!' });
    expect(r.status).toBe(423);
    await admin.post(`/api/usuarios/${(await q1<any>(`SELECT id FROM usuarios WHERE email='trafico2@despacho.demo'`)).id}/desbloquear`).set(H);
  });
  it('exige sesión en la API', async () => {
    expect((await request(app).get('/api/clientes')).status).toBe(401);
  });
  it('exige la cabecera anti-CSRF en peticiones de escritura', async () => {
    expect((await admin.post('/api/clientes').send({})).status).toBe(403);
  });
  it('cierra la sesión por inactividad', async () => {
    const a = await login('fiscal2@despacho.demo');
    expect((await a.get('/api/auth/me')).status).toBe(200);
    await pool.query(`UPDATE sesiones SET ultima_actividad = now() - interval '2 hours' WHERE usuario_id = (SELECT id FROM usuarios WHERE email='fiscal2@despacho.demo')`);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });
  it('devuelve el perfil con permisos', async () => {
    const r = await consulta.get('/api/auth/me');
    expect(r.body.rol).toBe('consulta');
    expect(r.body.permisos).toEqual([]);
  });
  it('el perfil de consulta no puede crear', async () => {
    const r = await consulta.post('/api/clientes').set(H).send({ tipo: 'particular', nombre: 'X' });
    expect(r.status).toBe(403);
  });
});

describe('Clientes', () => {
  let id: number;
  it('valida el NIF', async () => {
    const r = await admin.post('/api/clientes').set(H).send({ tipo: 'empresa', nombre: 'Prueba, S.L.', nif: 'B12345678' });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toMatch(/NIF|CIF/);
  });
  it('crea con código automático y cifra el IBAN', async () => {
    const r = await admin.post('/api/clientes').set(H).send({ tipo: 'particular', nombre: 'Persona de Prueba', nif: '12345678Z', iban: 'ES91 2100 0418 4502 0005 1332', email: 'p@prueba.test' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.codigo).toMatch(/^CLI-\d{5}$/);
    id = r.body.id;
    const fila = await q1<any>('SELECT iban_cifrado FROM clientes WHERE id = $1', [id]);
    expect(fila.iban_cifrado).toMatch(/^v1:/);
    const ficha = await admin.get(`/api/clientes/${id}`);
    expect(ficha.body.iban).toBe('ES9121000418450200051332');
    const fichaEmp = await laboral2.get(`/api/clientes/${id}`);
    expect(fichaEmp.body.iban).toBeNull();
    expect(fichaEmp.body.iban_enmascarado).toMatch(/1332$/);
  });
  it('busca y filtra', async () => {
    const r = await admin.get('/api/clientes?q=persona de prueba');
    expect(r.body.datos.some((c: any) => c.id === id)).toBe(true);
  });
  it('no elimina clientes con expedientes', async () => {
    const c = await q1<any>('SELECT cliente_id FROM expedientes LIMIT 1');
    expect((await admin.delete(`/api/clientes/${c.cliente_id}`).set(H)).status).toBe(409);
  });
});

describe('Expedientes y automatizaciones', () => {
  let id: number;
  it('crea el expediente asignando departamento, plazo, tareas y documentación según el tipo de trámite', async () => {
    const tipo = await q1<any>(`SELECT id, departamento_id FROM tipos_tramite WHERE codigo = 'TRA-TRANSF'`);
    const cli = await q1<any>(`SELECT id FROM clientes WHERE estado = 'activo' LIMIT 1`);
    const r = await admin.post('/api/expedientes').set(H).send({ cliente_id: cli.id, tipo_tramite_id: tipo.id, asunto: 'Transferencia de prueba' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.numero).toMatch(/^TRA-\d{4}-\d{5}$/);
    id = r.body.id;
    const e = (await admin.get(`/api/expedientes/${id}`)).body;
    expect(e.departamento_id).toBe(tipo.departamento_id);
    expect(e.fecha_limite).toBeTruthy();
    expect(e.documentos_requeridos.length).toBe(5);
    const tareas = (await admin.get(`/api/tareas?expediente_id=${id}`)).body;
    expect(tareas.length).toBe(3);
    const v = await q1<any>(`SELECT * FROM vencimientos WHERE origen_clave = $1`, [`exp:${id}`]);
    expect(v).toBeTruthy();
  });
  it('registra los cambios en la línea temporal', async () => {
    await admin.put(`/api/expedientes/${id}`).set(H).send({ prioridad: 'urgente', estado: 'pendiente_documentacion' });
    const h = (await admin.get(`/api/expedientes/${id}/historial`)).body;
    expect(h.some((a: any) => a.tipo === 'cambio_estado')).toBe(true);
    expect(h.some((a: any) => /prioridad/.test(a.descripcion))).toBe(true);
  });
  it('avanza a «en preparación» cuando toda la documentación está recibida', async () => {
    const e = (await admin.get(`/api/expedientes/${id}`)).body;
    for (const r of e.documentos_requeridos) await admin.put(`/api/expedientes/${id}/documentos-requeridos/${r.id}`).set(H).send({ estado: 'recibido' });
    expect((await admin.get(`/api/expedientes/${id}`)).body.estado).toBe('en_preparacion');
  });
  it('al pasar a subsanación crea tarea urgente y vencimiento crítico', async () => {
    await admin.put(`/api/expedientes/${id}`).set(H).send({ estado: 'subsanacion' });
    const t = (await admin.get(`/api/tareas?expediente_id=${id}`)).body;
    expect(t.some((x: any) => /subsanaci/i.test(x.titulo) && x.prioridad === 'urgente')).toBe(true);
    const v = await q1<any>(`SELECT * FROM vencimientos WHERE expediente_id = $1 AND tipo = 'subsanacion' AND critico`, [id]);
    expect(v).toBeTruthy();
  });
  it('duplica, archiva sin perder información y desarchiva', async () => {
    const d = await admin.post(`/api/expedientes/${id}/duplicar`).set(H);
    expect(d.status).toBe(201);
    expect(d.body.numero).not.toBe((await admin.get(`/api/expedientes/${id}`)).body.numero);
    expect((await admin.post(`/api/expedientes/${id}/archivar`).set(H)).status).toBe(200);
    const arch = (await admin.get(`/api/expedientes/${id}`)).body;
    expect(arch.estado).toBe('archivado');
    expect((await admin.get(`/api/expedientes/${id}/historial`)).body.length).toBeGreaterThan(3);
    await admin.post(`/api/expedientes/${id}/desarchivar`).set(H);
    expect((await admin.get(`/api/expedientes/${id}`)).body.estado).toBe('subsanacion');
  });
  it('exporta a PDF', async () => {
    const r = await admin.get(`/api/expedientes/${id}/pdf`).buffer(true).parse((res, cb) => { const b: Buffer[] = []; res.on('data', (c: Buffer) => b.push(c)); res.on('end', () => cb(null, Buffer.concat(b))); });
    expect(r.status).toBe(200);
    expect((r.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });
  it('aplica permisos por departamento', async () => {
    const fis = await q1<any>(`SELECT e.id FROM expedientes e JOIN departamentos d ON d.id = e.departamento_id WHERE d.codigo = 'FIS' AND e.responsable_id <> (SELECT id FROM usuarios WHERE email='laboral2@despacho.demo') AND NOT EXISTS (SELECT 1 FROM expediente_colaboradores x WHERE x.expediente_id = e.id AND x.usuario_id = (SELECT id FROM usuarios WHERE email='laboral2@despacho.demo')) LIMIT 1`);
    expect((await laboral2.get(`/api/expedientes/${fis.id}`)).status).toBe(403);
    const lista = (await laboral2.get('/api/expedientes?por_pagina=500&incluir_archivados=true')).body.datos;
    expect(lista.every((e: any) => e.departamento_codigo === 'LAB' || e.responsable_id)).toBe(true);
    expect(lista.some((e: any) => e.departamento_codigo === 'FIS' && e.id === fis.id)).toBe(false);
  });
  it('restringe expedientes confidenciales', async () => {
    const lab = await q1<any>(`SELECT e.id FROM expedientes e JOIN departamentos d ON d.id = e.departamento_id WHERE d.codigo = 'LAB' AND e.responsable_id = (SELECT id FROM usuarios WHERE email='laboral@despacho.demo') AND NOT EXISTS (SELECT 1 FROM expediente_colaboradores x WHERE x.expediente_id = e.id) LIMIT 1`);
    expect((await laboral2.get(`/api/expedientes/${lab.id}`)).status).toBe(200);
    await admin.put(`/api/expedientes/${lab.id}`).set(H).send({ restringido: true });
    expect((await laboral2.get(`/api/expedientes/${lab.id}`)).status).toBe(403);
    await admin.put(`/api/expedientes/${lab.id}`).set(H).send({ restringido: false });
  });
});

describe('Documentos', () => {
  let id: number;
  it('sube, descarga y versiona documentos en la carpeta del expediente', async () => {
    const e = await q1<any>(`SELECT id FROM expedientes WHERE estado <> 'archivado' LIMIT 1`);
    const up = await admin.post('/api/documentos').set(H).field('expediente_id', String(e.id)).field('tipo_documento', 'contrato').field('etiquetas', 'prueba, firmado')
      .attach('archivos', Buffer.from('%PDF-1.4 prueba'), { filename: 'contrato prueba.pdf', contentType: 'application/pdf' });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    id = up.body[0].id;
    const d = await q1<any>('SELECT ruta, sha256 FROM documentos WHERE id = $1', [id]);
    expect(d.ruta).toMatch(/^clientes\/CLI-\d{5}\/[A-Z]{3}-\d{4}-\d{5}\//);
    const dl = await admin.get(`/api/documentos/${id}/archivo`);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(/attachment/);
    const v2 = await admin.post(`/api/documentos/${id}/version`).set(H).attach('archivo', Buffer.from('%PDF-1.4 v2'), { filename: 'contrato prueba v2.pdf', contentType: 'application/pdf' });
    expect(v2.body.version).toBe(2);
    expect((await admin.get(`/api/documentos/${v2.body.id}/versiones`)).body.length).toBe(2);
  });
  it('rechaza extensiones no permitidas', async () => {
    const r = await admin.post('/api/documentos').set(H).attach('archivos', Buffer.from('MZ'), { filename: 'virus.exe' });
    expect(r.status).toBe(400);
  });
  it('lista documentación pendiente', async () => {
    const r = await admin.get('/api/documentos/pendientes');
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body)).toBe(true);
  });
});

describe('Facturación', () => {
  let id: number;
  it('calcula totales con IVA, retención y suplidos', async () => {
    const cli = await q1<any>(`SELECT id FROM clientes WHERE tipo = 'empresa' AND estado = 'activo' AND direccion IS NOT NULL LIMIT 1`);
    const r = await admin.post('/api/facturacion/facturas').set(H).send({ cliente_id: cli.id, retencion_pct: 15, lineas: [
      { descripcion: 'Honorarios', cantidad: 1, precio: 100, iva_pct: 21 }, { descripcion: 'Tasa', cantidad: 1, precio: 55.7, iva_pct: 0, es_suplido: true }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    id = r.body.id;
    const f = (await admin.get(`/api/facturacion/facturas/${id}`)).body;
    expect(f).toMatchObject({ base: 100, cuota_iva: 21, retencion: 15, suplidos: 55.7, total: 161.7, estado: 'borrador', numero_completo: null });
  });
  it('emite con numeración correlativa y huella encadenada', async () => {
    const r = await admin.post(`/api/facturacion/facturas/${id}/emitir`).set(H).send({});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.numero).toMatch(/^F\d{4}-\d{5}$/);
    const f = await q1<any>('SELECT huella, huella_anterior, cliente_snapshot FROM facturas WHERE id = $1', [id]);
    expect(f.huella).toHaveLength(64);
    expect(f.cliente_snapshot.nif).toBeTruthy();
  });
  it('no permite modificar ni borrar una factura emitida', async () => {
    expect((await admin.put(`/api/facturacion/facturas/${id}`).set(H).send({ retencion_pct: 0 })).status).toBe(400);
    expect((await admin.delete(`/api/facturacion/facturas/${id}`).set(H)).status).toBe(409);
  });
  it('registra cobros y controla excesos', async () => {
    expect((await admin.post(`/api/facturacion/facturas/${id}/cobros`).set(H).send({ fecha: '2026-12-08', importe: 500, medio: 'transferencia' })).status).toBe(400);
    expect((await admin.post(`/api/facturacion/facturas/${id}/cobros`).set(H).send({ fecha: '2026-12-08', importe: 61.7, medio: 'transferencia' })).status).toBe(201);
    expect((await admin.get(`/api/facturacion/facturas/${id}`)).body.estado).toBe('cobro_parcial');
  });
  it('rectifica con serie específica', async () => {
    const r = await admin.post(`/api/facturacion/facturas/${id}/rectificar`).set(H).send({ motivo: 'Error en el importe' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.numero).toMatch(/^R\d{4}-\d{5}$/);
    expect((await admin.get(`/api/facturacion/facturas/${id}`)).body.estado).toBe('rectificada');
  });
  it('un empleado no puede emitir facturas', async () => {
    expect((await laboral2.post('/api/facturacion/facturas').set(H).send({})).status).toBe(403);
  });
});

describe('Módulos y listados', () => {
  const rutas = ['/api/dashboard', '/api/clientes', '/api/expedientes', '/api/tareas', '/api/documentos', '/api/comunicaciones', '/api/laboral/trabajadores',
    '/api/laboral/resumen', '/api/vehiculos', '/api/fiscal/obligaciones', '/api/fiscal/calendario?ejercicio=2026', '/api/fiscal/presentaciones', '/api/fiscal/resumen',
    '/api/facturacion/facturas', '/api/facturacion/presupuestos', '/api/facturacion/gastos', '/api/facturacion/resumen', '/api/notificaciones',
    '/api/calendario?desde=2026-12-01&hasta=2026-12-31', '/api/buscar?q=garc', '/api/informes', '/api/admin/auditoria', '/api/admin/conservacion',
    '/api/maestros/tipos-tramite', '/api/maestros/conceptos', '/api/maestros/configuracion', '/api/usuarios', '/api/admin/estado'];
  for (const r of rutas) {
    it(`GET ${r}`, async () => {
      const res = await admin.get(r);
      expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
    });
  }
  it('todos los informes se generan y exportan', async () => {
    const lista = (await admin.get('/api/informes')).body;
    expect(lista.length).toBe(10);
    for (const i of lista) {
      const r = await admin.get(`/api/informes/${i.id}?desde=2026-01-01&hasta=2026-12-31`);
      expect(r.status, `${i.id}: ${JSON.stringify(r.body).slice(0, 200)}`).toBe(200);
      const x = await admin.get(`/api/informes/${i.id}/exportar?formato=xlsx&desde=2026-01-01&hasta=2026-12-31`);
      expect(x.status).toBe(200);
      const p = await admin.get(`/api/informes/${i.id}/exportar?formato=pdf&desde=2026-01-01&hasta=2026-12-31`);
      expect(p.status).toBe(200);
    }
  });
  it('mueve tareas en el Kanban', async () => {
    const t = await q1<any>(`SELECT id FROM tareas WHERE estado = 'pendiente' LIMIT 1`);
    expect((await admin.post(`/api/tareas/${t.id}/mover`).set(H).send({ estado: 'completada', orden: 0 })).status).toBe(200);
    const x = await q1<any>('SELECT estado, completada_at FROM tareas WHERE id = $1', [t.id]);
    expect(x.estado).toBe('completada');
    expect(x.completada_at).toBeTruthy();
  });
  it('registra una notificación de la Administración y avisa al responsable', async () => {
    const e = await q1<any>(`SELECT id, responsable_id FROM expedientes WHERE responsable_id IS NOT NULL AND estado = 'en_tramitacion' LIMIT 1`);
    const antes = await q1<any>('SELECT count(*)::int AS n FROM notificaciones WHERE usuario_id = $1', [e.responsable_id]);
    const cli = await q1<any>('SELECT cliente_id FROM expedientes WHERE id = $1', [e.id]);
    const r = await admin.post('/api/comunicaciones').set(H).send({ cliente_id: cli.cliente_id, expediente_id: e.id, tipo: 'notificacion_administracion', direccion: 'entrante', asunto: 'Resolución notificada en sede' });
    expect(r.status).toBe(201);
    const despues = await q1<any>('SELECT count(*)::int AS n FROM notificaciones WHERE usuario_id = $1', [e.responsable_id]);
    expect(despues.n).toBeGreaterThan(antes.n);
  });
  it('genera el calendario fiscal y las presentaciones de un periodo', async () => {
    const r = await admin.post('/api/fiscal/calendario/generar').set(H).send({ ejercicio: 2028 });
    expect(r.body.creados).toBeGreaterThan(10);
    const k = await q1<any>(`SELECT k.id FROM calendario_fiscal k JOIN obligaciones_fiscales o ON o.id = k.obligacion_id WHERE o.modelo = '303' AND k.ejercicio = 2028 AND k.periodo = '1T'`);
    const g = await admin.post('/api/fiscal/presentaciones/generar').set(H).send({ calendario_id: k.id });
    expect(g.body.creadas).toBeGreaterThan(0);
    // 20/04/2028 es jueves: no se desplaza
    expect((await q1<any>('SELECT fecha_limite FROM calendario_fiscal WHERE id = $1', [k.id])).fecha_limite).toBe('2028-04-20');
  });
  it('ejecuta las automatizaciones diarias', async () => {
    const r = await admin.post('/api/admin/automatizaciones/ejecutar').set(H);
    expect(r.status).toBe(200);
    expect(r.body).toHaveProperty('avisos_vencimientos');
  });
  it('registra auditoría de accesos', async () => {
    const r = await admin.get('/api/admin/auditoria?accion=login');
    expect(r.body.total).toBeGreaterThan(0);
  });
});
