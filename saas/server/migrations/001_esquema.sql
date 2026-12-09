-- =====================================================================
-- Despacho SaaS · Esquema inicial (PostgreSQL 14+)
-- Modelo relacional único compartido por todos los módulos.
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Normaliza texto para búsquedas sin tildes ni mayúsculas
CREATE OR REPLACE FUNCTION f_norm(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT lower(public.unaccent('public.unaccent', coalesce(t, ''))) $$;
CREATE OR REPLACE FUNCTION f_arr(a text[]) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT array_to_string(a, ' ') $$;

-- ---------------------------------------------------------------------
-- Organización
-- ---------------------------------------------------------------------
CREATE TABLE departamentos (
  id          serial PRIMARY KEY,
  codigo      varchar(3) NOT NULL UNIQUE,         -- LAB, FIS, ADM, TRA
  nombre      text NOT NULL,
  color       varchar(7) NOT NULL,                -- color corporativo del departamento
  icono       text
);

CREATE TYPE rol_usuario AS ENUM ('admin','director','responsable','empleado','consulta');

CREATE TABLE usuarios (
  id                serial PRIMARY KEY,
  email             text NOT NULL UNIQUE,
  password_hash     text NOT NULL,
  nombre            text NOT NULL,
  departamento_id   int REFERENCES departamentos(id),
  cargo             text,
  rol               rol_usuario NOT NULL DEFAULT 'empleado',
  activo            boolean NOT NULL DEFAULT true,
  intentos_fallidos int NOT NULL DEFAULT 0,
  bloqueado_hasta   timestamptz,
  ultimo_acceso     timestamptz,
  debe_cambiar_password boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
  id              uuid PRIMARY KEY,
  token_hash      char(64) NOT NULL UNIQUE,         -- SHA-256 del token de la cookie (el token no se guarda)
  usuario_id      int NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  ultima_actividad timestamptz NOT NULL DEFAULT now(),
  expira_at       timestamptz NOT NULL,
  ip              text,
  user_agent      text,
  revocada        boolean NOT NULL DEFAULT false
);
CREATE INDEX ix_sesiones_usuario ON sesiones(usuario_id);

-- Contadores para numeración correlativa (clientes, expedientes, facturas…)
CREATE TABLE contadores (
  clave   text PRIMARY KEY,
  ultimo  int NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
CREATE TYPE tipo_cliente AS ENUM ('particular','autonomo','empresa','entidad');
CREATE TYPE estado_cliente AS ENUM ('activo','inactivo','potencial','bloqueado');

CREATE TABLE clientes (
  id                serial PRIMARY KEY,
  codigo            text NOT NULL UNIQUE,                 -- CLI-00001
  tipo              tipo_cliente NOT NULL,
  nombre            text NOT NULL,                        -- nombre o razón social
  nif               text,
  direccion         text,
  codigo_postal     varchar(5),
  localidad         text,
  provincia         text,
  telefono          text,
  email             text,
  persona_contacto  text,
  iban_cifrado      text,                                 -- AES-256-GCM (art. 32 RGPD)
  iban_ultimos      varchar(4),                           -- para mostrar enmascarado
  titular_cuenta    text,
  observaciones     text,
  fecha_alta        date NOT NULL DEFAULT current_date,
  estado            estado_cliente NOT NULL DEFAULT 'activo',
  fecha_baja        date,
  bloqueado_at      timestamptz,                          -- art. 32 LOPDGDD
  created_by        int REFERENCES usuarios(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_clientes_nif ON clientes(upper(nif)) WHERE nif IS NOT NULL AND nif <> '';
CREATE INDEX ix_clientes_busqueda ON clientes USING gin (f_norm(nombre || ' ' || coalesce(nif,'') || ' ' || codigo || ' ' || coalesce(email,'')) gin_trgm_ops);

-- Registro de consentimientos (arts. 6.1.a y 7 RGPD)
CREATE TABLE consentimientos (
  id            serial PRIMARY KEY,
  cliente_id    int NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  finalidad     text NOT NULL,
  otorgado      boolean NOT NULL,
  fecha         timestamptz NOT NULL DEFAULT now(),
  medio         text,                       -- firma, email, formulario…
  revocado_at   timestamptz,
  usuario_id    int REFERENCES usuarios(id),
  observaciones text
);

-- ---------------------------------------------------------------------
-- Catálogo de trámites (alimenta automatizaciones)
-- ---------------------------------------------------------------------
CREATE TABLE tipos_tramite (
  id                    serial PRIMARY KEY,
  departamento_id       int NOT NULL REFERENCES departamentos(id),
  codigo                text NOT NULL UNIQUE,
  nombre                text NOT NULL,
  plazo_dias            int,                       -- plazo orientativo para fecha límite
  plazo_habiles         boolean NOT NULL DEFAULT false,
  base_legal            text,
  tareas_plantilla      jsonb NOT NULL DEFAULT '[]',   -- [{titulo, dias}]
  documentos_requeridos jsonb NOT NULL DEFAULT '[]',   -- ["DNI titular", …]
  honorarios_defecto    numeric(12,2),
  activo                boolean NOT NULL DEFAULT true
);

-- ---------------------------------------------------------------------
-- Laboral: trabajadores de empresas cliente
-- ---------------------------------------------------------------------
CREATE TABLE trabajadores (
  id                 serial PRIMARY KEY,
  empresa_id         int NOT NULL REFERENCES clientes(id),
  nombre             text NOT NULL,
  nif                text,
  naf_cifrado        text,                   -- nº afiliación SS cifrado
  naf_ultimos        varchar(4),
  fecha_nacimiento   date,
  email              text,
  telefono           text,
  puesto             text,
  grupo_cotizacion   text,
  tipo_contrato      text,                   -- indefinido, temporal, formativo, fijo-discontinuo…
  codigo_contrato    varchar(3),             -- clave SEPE (100, 189, 401, 501…)
  jornada            text,                   -- completa / parcial %
  convenio           text,
  fecha_alta         date,
  fecha_fin_contrato date,
  fecha_baja         date,
  motivo_baja        text,
  estado             text NOT NULL DEFAULT 'alta' CHECK (estado IN ('alta','baja','it','excedencia')),
  observaciones      text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_trabajadores_empresa ON trabajadores(empresa_id);

-- ---------------------------------------------------------------------
-- Tráfico: vehículos
-- ---------------------------------------------------------------------
CREATE TABLE vehiculos (
  id                          serial PRIMARY KEY,
  matricula                   text NOT NULL,
  marca                       text,
  modelo                      text,
  bastidor                    varchar(17),
  fecha_primera_matriculacion date,
  tipo_vehiculo               text,         -- turismo, motocicleta, furgoneta, camión…
  cliente_id                  int REFERENCES clientes(id),   -- titular actual (cliente)
  titular_actual              text,
  titular_anterior            text,
  fecha_itv                   date,         -- próxima ITV
  distintivo_ambiental        text,         -- 0, ECO, C, B, sin distintivo
  observaciones               text,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_vehiculos_matricula ON vehiculos(upper(replace(matricula,' ','')));

-- ---------------------------------------------------------------------
-- Expedientes (módulo central)
-- ---------------------------------------------------------------------
CREATE TYPE prioridad AS ENUM ('baja','media','alta','urgente');
CREATE TYPE estado_expediente AS ENUM (
  'nuevo','en_preparacion','pendiente_documentacion','presentado','en_tramitacion',
  'subsanacion','resuelto','finalizado','archivado','bloqueado');

CREATE TABLE expedientes (
  id                 serial PRIMARY KEY,
  numero             text NOT NULL UNIQUE,                -- LAB-2026-00001
  cliente_id         int NOT NULL REFERENCES clientes(id),
  departamento_id    int NOT NULL REFERENCES departamentos(id),
  tipo_tramite_id    int REFERENCES tipos_tramite(id),
  asunto             text NOT NULL,
  descripcion        text,
  fecha_apertura     date NOT NULL DEFAULT current_date,
  fecha_limite       date,
  responsable_id     int REFERENCES usuarios(id),
  prioridad          prioridad NOT NULL DEFAULT 'media',
  estado             estado_expediente NOT NULL DEFAULT 'nuevo',
  estado_previo      estado_expediente,                   -- para restaurar al desarchivar
  notas_internas     text,
  proximas_acciones  text,
  coste              numeric(12,2) NOT NULL DEFAULT 0,    -- suplidos / costes
  honorarios         numeric(12,2) NOT NULL DEFAULT 0,
  fecha_finalizacion date,
  restringido        boolean NOT NULL DEFAULT false,      -- acceso solo responsable/colaboradores
  -- vínculos de módulo
  trabajador_id      int REFERENCES trabajadores(id),
  vehiculo_id        int REFERENCES vehiculos(id),
  -- procedimiento administrativo / presentación (comunes a ADM, FIS, TRA)
  administracion     text,       -- estatal, autonómica, local, AEAT, TGSS, DGT…
  organismo          text,
  numero_registro    text,
  fecha_presentacion date,
  justificante_documento_id int,
  plazo_resolucion_dias int,
  fecha_notificacion date,
  -- fiscal
  modelo_tributario  text,
  ejercicio          int,
  periodo            text,       -- 1T, 2T, 3T, 4T, 0A, 01…12
  -- recurrencia
  origen             text,       -- manual, automatico, recurrente, duplicado
  origen_id          int,
  created_by         int REFERENCES usuarios(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_exp_cliente ON expedientes(cliente_id);
CREATE INDEX ix_exp_dep_estado ON expedientes(departamento_id, estado);
CREATE INDEX ix_exp_responsable ON expedientes(responsable_id);
CREATE INDEX ix_exp_limite ON expedientes(fecha_limite);
CREATE INDEX ix_exp_busqueda ON expedientes USING gin (f_norm(numero || ' ' || asunto || ' ' || coalesce(numero_registro,'')) gin_trgm_ops);

CREATE TABLE expediente_colaboradores (
  expediente_id int NOT NULL REFERENCES expedientes(id) ON DELETE CASCADE,
  usuario_id    int NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (expediente_id, usuario_id)
);

-- Línea temporal / histórico de actuaciones (se alimenta automáticamente)
CREATE TABLE actuaciones (
  id             bigserial PRIMARY KEY,
  expediente_id  int REFERENCES expedientes(id) ON DELETE CASCADE,
  cliente_id     int REFERENCES clientes(id) ON DELETE CASCADE,
  usuario_id     int REFERENCES usuarios(id),
  tipo           text NOT NULL,   -- creacion, cambio_estado, cambio, documento, comunicacion, tarea, nota, actuacion, factura
  descripcion    text NOT NULL,
  datos          jsonb,
  fecha          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_act_exp ON actuaciones(expediente_id, fecha DESC);
CREATE INDEX ix_act_cli ON actuaciones(cliente_id, fecha DESC);

-- ---------------------------------------------------------------------
-- Gestión documental
-- ---------------------------------------------------------------------
CREATE TABLE documentos (
  id               serial PRIMARY KEY,
  grupo_id         uuid NOT NULL,          -- agrupa versiones del mismo documento
  version          int NOT NULL DEFAULT 1,
  es_ultima        boolean NOT NULL DEFAULT true,
  cliente_id       int REFERENCES clientes(id),
  expediente_id    int REFERENCES expedientes(id),
  departamento_id  int REFERENCES departamentos(id),
  vehiculo_id      int REFERENCES vehiculos(id),
  trabajador_id    int REFERENCES trabajadores(id),
  tipo_documento   text NOT NULL DEFAULT 'otro',
  nombre           text NOT NULL,
  nombre_archivo   text NOT NULL,
  ruta             text NOT NULL,           -- relativa al almacenamiento
  mime             text NOT NULL,
  tamano           bigint NOT NULL,
  sha256           char(64) NOT NULL,
  etiquetas        text[] NOT NULL DEFAULT '{}',
  fecha_caducidad  date,
  es_plantilla     boolean NOT NULL DEFAULT false,
  confidencial     boolean NOT NULL DEFAULT false,
  descripcion      text,
  subido_por       int REFERENCES usuarios(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_doc_grupo ON documentos(grupo_id);
CREATE INDEX ix_doc_exp ON documentos(expediente_id) WHERE es_ultima;
CREATE INDEX ix_doc_cli ON documentos(cliente_id) WHERE es_ultima;
CREATE INDEX ix_doc_busqueda ON documentos USING gin (f_norm(nombre || ' ' || tipo_documento || ' ' || f_arr(etiquetas)) gin_trgm_ops);

ALTER TABLE expedientes ADD CONSTRAINT fk_exp_justificante FOREIGN KEY (justificante_documento_id) REFERENCES documentos(id) ON DELETE SET NULL;

-- Documentación necesaria por expediente (checklist)
CREATE TABLE documentos_requeridos (
  id               serial PRIMARY KEY,
  expediente_id    int NOT NULL REFERENCES expedientes(id) ON DELETE CASCADE,
  nombre           text NOT NULL,
  estado           text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','solicitado','recibido','revisado','no_aplica')),
  documento_id     int REFERENCES documentos(id) ON DELETE SET NULL,
  fecha_solicitud  date,
  fecha_recepcion  date,
  observaciones    text
);
CREATE INDEX ix_docreq_exp ON documentos_requeridos(expediente_id);

-- ---------------------------------------------------------------------
-- Tareas
-- ---------------------------------------------------------------------
CREATE TYPE estado_tarea AS ENUM ('pendiente','en_curso','en_revision','completada');

CREATE TABLE tareas (
  id              serial PRIMARY KEY,
  titulo          text NOT NULL,
  descripcion     text,
  cliente_id      int REFERENCES clientes(id),
  expediente_id   int REFERENCES expedientes(id) ON DELETE CASCADE,
  responsable_id  int REFERENCES usuarios(id),
  creado_por      int REFERENCES usuarios(id),
  fecha_limite    date,
  recordatorio_at timestamptz,
  prioridad       prioridad NOT NULL DEFAULT 'media',
  estado          estado_tarea NOT NULL DEFAULT 'pendiente',
  orden           int NOT NULL DEFAULT 0,
  completada_at   timestamptz,
  origen          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tareas_resp ON tareas(responsable_id, estado);
CREATE INDEX ix_tareas_exp ON tareas(expediente_id);

CREATE TABLE tarea_comentarios (
  id          serial PRIMARY KEY,
  tarea_id    int NOT NULL REFERENCES tareas(id) ON DELETE CASCADE,
  usuario_id  int REFERENCES usuarios(id),
  texto       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Calendario y vencimientos
-- ---------------------------------------------------------------------
CREATE TABLE vencimientos (
  id               serial PRIMARY KEY,
  titulo           text NOT NULL,
  descripcion      text,
  tipo             text NOT NULL CHECK (tipo IN ('fiscal','laboral','contrato','administrativo','subsanacion','expediente','itv','cita','tarea','otro')),
  fecha            date NOT NULL,
  hora             time,
  departamento_id  int REFERENCES departamentos(id),
  cliente_id       int REFERENCES clientes(id) ON DELETE CASCADE,
  expediente_id    int REFERENCES expedientes(id) ON DELETE CASCADE,
  vehiculo_id      int REFERENCES vehiculos(id) ON DELETE CASCADE,
  trabajador_id    int REFERENCES trabajadores(id) ON DELETE CASCADE,
  avisos_dias      int[] NOT NULL DEFAULT '{30,15,7,3,1}',
  critico          boolean NOT NULL DEFAULT false,
  completado       boolean NOT NULL DEFAULT false,
  origen           text,                 -- manual, expediente, contrato, itv, fiscal
  origen_clave     text UNIQUE,          -- evita duplicados de vencimientos automáticos
  created_by       int REFERENCES usuarios(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_venc_fecha ON vencimientos(fecha) WHERE NOT completado;

CREATE TABLE vencimiento_destinatarios (
  vencimiento_id int NOT NULL REFERENCES vencimientos(id) ON DELETE CASCADE,
  usuario_id     int NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (vencimiento_id, usuario_id)
);

-- ---------------------------------------------------------------------
-- Notificaciones internas
-- ---------------------------------------------------------------------
CREATE TABLE notificaciones (
  id          bigserial PRIMARY KEY,
  usuario_id  int NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo        text NOT NULL DEFAULT 'info',     -- info, aviso, critico
  titulo      text NOT NULL,
  mensaje     text,
  enlace      text,
  leida       boolean NOT NULL DEFAULT false,
  clave       text,                             -- deduplicación de avisos automáticos
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, clave)
);
CREATE INDEX ix_notif_usuario ON notificaciones(usuario_id, leida, created_at DESC);

-- ---------------------------------------------------------------------
-- Fiscal: obligaciones y calendario configurable
-- ---------------------------------------------------------------------
CREATE TABLE obligaciones_fiscales (
  id            serial PRIMARY KEY,
  modelo        text NOT NULL UNIQUE,      -- 303, 111, 130, 200…
  nombre        text NOT NULL,
  periodicidad  text NOT NULL CHECK (periodicidad IN ('mensual','trimestral','anual')),
  base_legal    text,
  activo        boolean NOT NULL DEFAULT true
);

-- Calendario fiscal configurable: una fila por modelo/periodo con su fecha límite
CREATE TABLE calendario_fiscal (
  id             serial PRIMARY KEY,
  obligacion_id  int NOT NULL REFERENCES obligaciones_fiscales(id) ON DELETE CASCADE,
  ejercicio      int NOT NULL,
  periodo        text NOT NULL,
  fecha_inicio   date,
  fecha_limite   date NOT NULL,
  observaciones  text,
  UNIQUE (obligacion_id, ejercicio, periodo)
);

CREATE TABLE cliente_obligaciones (
  id             serial PRIMARY KEY,
  cliente_id     int NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  obligacion_id  int NOT NULL REFERENCES obligaciones_fiscales(id),
  responsable_id int REFERENCES usuarios(id),
  activo         boolean NOT NULL DEFAULT true,
  desde          date,
  observaciones  text,
  UNIQUE (cliente_id, obligacion_id)
);

-- Control de cada presentación: documentación recibida → revisada → presentada
CREATE TABLE presentaciones_fiscales (
  id                    serial PRIMARY KEY,
  cliente_obligacion_id int NOT NULL REFERENCES cliente_obligaciones(id) ON DELETE CASCADE,
  calendario_id         int NOT NULL REFERENCES calendario_fiscal(id),
  expediente_id         int REFERENCES expedientes(id) ON DELETE SET NULL,
  estado                text NOT NULL DEFAULT 'pendiente_documentacion'
                        CHECK (estado IN ('pendiente_documentacion','documentacion_recibida','revisada','presentada','no_procede')),
  fecha_recepcion       date,
  fecha_revision        date,
  fecha_presentacion    date,
  resultado             text CHECK (resultado IN ('ingresar','devolver','compensar','cero','domiciliado','aplazado') OR resultado IS NULL),
  importe               numeric(12,2),
  csv_justificante      text,
  observaciones         text,
  UNIQUE (cliente_obligacion_id, calendario_id)
);

-- ---------------------------------------------------------------------
-- Facturación y control económico
-- ---------------------------------------------------------------------
CREATE TABLE conceptos_facturacion (
  id               serial PRIMARY KEY,
  codigo           text NOT NULL UNIQUE,
  descripcion      text NOT NULL,
  precio           numeric(12,2) NOT NULL DEFAULT 0,
  iva_pct          numeric(5,2) NOT NULL DEFAULT 21,
  aplica_retencion boolean NOT NULL DEFAULT true,
  es_suplido       boolean NOT NULL DEFAULT false,   -- art. 78.Tres.3º LIVA: no integra base
  departamento_id  int REFERENCES departamentos(id),
  activo           boolean NOT NULL DEFAULT true
);

CREATE TABLE presupuestos (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  cliente_id       int NOT NULL REFERENCES clientes(id),
  expediente_id    int REFERENCES expedientes(id),
  departamento_id  int REFERENCES departamentos(id),
  fecha            date NOT NULL DEFAULT current_date,
  validez_dias     int NOT NULL DEFAULT 30,
  estado           text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','enviado','aceptado','rechazado','facturado')),
  retencion_pct    numeric(5,2) NOT NULL DEFAULT 0,
  base             numeric(12,2) NOT NULL DEFAULT 0,
  cuota_iva        numeric(12,2) NOT NULL DEFAULT 0,
  retencion        numeric(12,2) NOT NULL DEFAULT 0,
  suplidos         numeric(12,2) NOT NULL DEFAULT 0,
  total            numeric(12,2) NOT NULL DEFAULT 0,
  observaciones    text,
  created_by       int REFERENCES usuarios(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE facturas (
  id               serial PRIMARY KEY,
  serie            text NOT NULL,                 -- F (ordinaria), R (rectificativa)
  numero           int,                           -- se asigna al emitir (correlativa por serie y año)
  numero_completo  text UNIQUE,                   -- F2026-00001
  tipo             text NOT NULL DEFAULT 'ordinaria' CHECK (tipo IN ('ordinaria','rectificativa')),
  rectifica_id     int REFERENCES facturas(id),
  motivo_rectificacion text,
  cliente_id       int NOT NULL REFERENCES clientes(id),
  expediente_id    int REFERENCES expedientes(id),
  departamento_id  int REFERENCES departamentos(id),
  presupuesto_id   int REFERENCES presupuestos(id),
  fecha_emision    date,
  fecha_operacion  date,
  fecha_vencimiento date,
  estado           text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','emitida','cobrada','cobro_parcial','impagada','rectificada')),
  retencion_pct    numeric(5,2) NOT NULL DEFAULT 0,
  base             numeric(12,2) NOT NULL DEFAULT 0,
  cuota_iva        numeric(12,2) NOT NULL DEFAULT 0,
  retencion        numeric(12,2) NOT NULL DEFAULT 0,
  suplidos         numeric(12,2) NOT NULL DEFAULT 0,
  total            numeric(12,2) NOT NULL DEFAULT 0,
  cobrado          numeric(12,2) NOT NULL DEFAULT 0,
  forma_pago       text,
  observaciones    text,
  -- Preparación SIF / VERI*FACTU (RD 1007/2023, Orden HAC/1177/2024)
  huella           char(64),                      -- SHA-256 del registro de facturación
  huella_anterior  char(64),                      -- encadenamiento
  registro_generado_at timestamptz,
  -- instantánea de datos del destinatario en el momento de emitir (art. 6 RD 1619/2012)
  cliente_snapshot jsonb,
  created_by       int REFERENCES usuarios(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (serie, numero, fecha_emision)
);
CREATE INDEX ix_fact_cliente ON facturas(cliente_id);
CREATE INDEX ix_fact_estado ON facturas(estado);

CREATE TABLE lineas_documento (
  id              serial PRIMARY KEY,
  factura_id      int REFERENCES facturas(id) ON DELETE CASCADE,
  presupuesto_id  int REFERENCES presupuestos(id) ON DELETE CASCADE,
  concepto_id     int REFERENCES conceptos_facturacion(id),
  descripcion     text NOT NULL,
  cantidad        numeric(12,3) NOT NULL DEFAULT 1,
  precio          numeric(12,2) NOT NULL,
  descuento_pct   numeric(5,2) NOT NULL DEFAULT 0,
  iva_pct         numeric(5,2) NOT NULL DEFAULT 21,
  es_suplido      boolean NOT NULL DEFAULT false,
  orden           int NOT NULL DEFAULT 0,
  CHECK ((factura_id IS NOT NULL) <> (presupuesto_id IS NOT NULL))
);

CREATE TABLE cobros (
  id          serial PRIMARY KEY,
  factura_id  int NOT NULL REFERENCES facturas(id) ON DELETE CASCADE,
  fecha       date NOT NULL DEFAULT current_date,
  importe     numeric(12,2) NOT NULL CHECK (importe <> 0),
  medio       text NOT NULL DEFAULT 'transferencia',
  referencia  text,
  usuario_id  int REFERENCES usuarios(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gastos (
  id               serial PRIMARY KEY,
  fecha            date NOT NULL DEFAULT current_date,
  proveedor        text NOT NULL,
  nif_proveedor    text,
  numero_factura   text,
  concepto         text NOT NULL,
  categoria        text,
  departamento_id  int REFERENCES departamentos(id),
  expediente_id    int REFERENCES expedientes(id),
  base             numeric(12,2) NOT NULL DEFAULT 0,
  iva_pct          numeric(5,2) NOT NULL DEFAULT 21,
  cuota_iva        numeric(12,2) NOT NULL DEFAULT 0,
  total            numeric(12,2) NOT NULL DEFAULT 0,
  pagado           boolean NOT NULL DEFAULT true,
  documento_id     int REFERENCES documentos(id) ON DELETE SET NULL,
  created_by       int REFERENCES usuarios(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Comunicaciones
-- ---------------------------------------------------------------------
CREATE TABLE comunicaciones (
  id             serial PRIMARY KEY,
  cliente_id     int NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  expediente_id  int REFERENCES expedientes(id) ON DELETE SET NULL,
  tipo           text NOT NULL CHECK (tipo IN ('llamada','email','reunion','mensaje','solicitud_documentacion','aviso','notificacion_administracion')),
  direccion      text NOT NULL DEFAULT 'saliente' CHECK (direccion IN ('entrante','saliente','interna')),
  asunto         text NOT NULL,
  contenido      text,
  fecha          timestamptz NOT NULL DEFAULT now(),
  canal_externo_id text,           -- id de mensaje en integraciones futuras (Graph, WhatsApp)
  usuario_id     int REFERENCES usuarios(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_com_cliente ON comunicaciones(cliente_id, fecha DESC);

-- ---------------------------------------------------------------------
-- Auditoría (art. 5.2 y 32 RGPD: responsabilidad proactiva y trazabilidad)
-- ---------------------------------------------------------------------
CREATE TABLE auditoria (
  id          bigserial PRIMARY KEY,
  usuario_id  int REFERENCES usuarios(id) ON DELETE SET NULL,
  accion      text NOT NULL,      -- login, login_fallido, logout, crear, modificar, eliminar, ver, descargar, exportar
  entidad     text,
  entidad_id  text,
  detalle     jsonb,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_aud_fecha ON auditoria(created_at DESC);
CREATE INDEX ix_aud_entidad ON auditoria(entidad, entidad_id);

-- ---------------------------------------------------------------------
-- Configuración (política de conservación, empresa emisora, avisos…)
-- ---------------------------------------------------------------------
CREATE TABLE configuracion (
  clave  text PRIMARY KEY,
  valor  jsonb NOT NULL
);

CREATE TABLE ejecuciones_automatizacion (
  id          serial PRIMARY KEY,
  tarea       text NOT NULL,
  inicio      timestamptz NOT NULL DEFAULT now(),
  fin         timestamptz,
  resultado   jsonb,
  error       text
);
