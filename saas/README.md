# Despacho · Aplicación de gestión integral para asesoría y gestoría

Aplicación web para gestionar clientes, expedientes, documentación, plazos, tareas, comunicaciones y facturación de los cuatro departamentos del despacho: **laboral**, **fiscal y contable**, **gestión administrativa** y **tráfico**.

- **Frontend:** React 19, TypeScript y Tailwind CSS 4 (Vite). Interfaz en español, fechas DD/MM/AAAA y euros.
- **Backend:** API REST con Node.js, Express 5 y TypeScript. Validación con zod y SQL parametrizado.
- **Base de datos:** PostgreSQL 16 (extensiones `unaccent` y `pg_trgm`).
- **Pruebas:** 66 pruebas de integración (vitest y supertest) sobre una base de datos real.

La arquitectura, el modelo de datos, la navegación y la base legal de cada función están en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Usarla como aplicación (producción)

Para dejarla en Internet con HTTPS, instalable como app en ordenadores y móviles (PWA) y con copias diarias, siga **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**. En resumen: `cd despliegue && cp .env.example .env` (completar), `docker compose up -d --build` y una sola vez `docker compose run --rm app node server/dist/inicializar.js` (crea el primer administrador y los catálogos, sin datos de demostración).

## Puesta en marcha (desarrollo)

Requisitos: Node.js 22 o superior y PostgreSQL 14 o superior.

```bash
# 1. Base de datos (una sola vez)
sudo -u postgres psql -c "CREATE USER despacho WITH PASSWORD 'cambie-esta-clave';"
sudo -u postgres psql -c "CREATE DATABASE despacho OWNER despacho;"
sudo -u postgres psql -d despacho -c "CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

# 2. Configuración
cp server/.env.example server/.env     # edite DATABASE_URL y, en producción, ENCRYPTION_KEY
openssl rand -hex 32                    # valor para ENCRYPTION_KEY

# 3. Dependencias, esquema y datos de demostración
npm install
npm run db:migrate
npm run db:seed        # BORRA la base de datos y carga datos ficticios. No lo ejecute en producción.

# 4. Desarrollo (API en :4000 y web en :5173)
npm run dev

# 5. Producción (la API sirve también la web compilada)
npm run build
NODE_ENV=production npm start
```

### Usuarios de demostración

Todos tienen la contraseña `Despacho2026!`. Los datos de demostración son ficticios: no hay datos reales de clientes en el repositorio.

| Usuario | Perfil |
|---|---|
| `admin@despacho.demo` | Administrador |
| `direccion@despacho.demo` | Director del despacho |
| `laboral@despacho.demo`, `fiscal@despacho.demo`, `admin.tramites@despacho.demo`, `trafico@despacho.demo` | Responsables de departamento |
| `laboral2@despacho.demo`, `fiscal2@despacho.demo`, `trafico2@despacho.demo` | Empleados |
| `consulta@despacho.demo` | Usuario de consulta (solo lectura) |

## Variables de entorno (`server/.env`)

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `ENCRYPTION_KEY` | 64 caracteres hexadecimales. Cifra IBAN y número de afiliación (AES-256-GCM). **Obligatoria en producción**; si se pierde, esos datos no se pueden recuperar. |
| `STORAGE_DIR` | Carpeta de documentos, fuera de la carpeta pública. |
| `SESSION_IDLE_MINUTES` / `SESSION_MAX_HOURS` | Cierre de sesión por inactividad (30 min) y duración máxima (12 h). |
| `COOKIE_SECURE` | `true` cuando se sirve por HTTPS (obligatorio en producción). |
| `AUTOMATIONS_CRON` | Ejecuta las automatizaciones diarias (07:00, hora de Madrid). |

## Copias de seguridad

```bash
scripts/copia-seguridad.sh /ruta/copias 35     # pg_dump + documentos + suma SHA-256; borra copias de más de 35 días
scripts/restaurar.sh /ruta/copias/bd-AAAAMMDD-HHMMSS.dump /ruta/copias/documentos-AAAAMMDD-HHMMSS.tar.gz
```

Programe la copia a diario, guarde una copia cifrada fuera de las instalaciones y pruebe la restauración periódicamente (art. 32.1.c y d RGPD).

## Pruebas

```bash
npm test     # crea y siembra la base de datos despacho_test y ejecuta las 66 pruebas
```

## Antes de usarla con datos reales

1. Despliegue con HTTPS (`COOKIE_SECURE=true`), `ENCRYPTION_KEY` propia y una contraseña de base de datos robusta.
2. Cambie las contraseñas de los usuarios de demostración, o vacíe la base de datos y cree los usuarios reales desde **Empleados**.
3. Rellene **Administración › Datos del despacho** (emisor de las facturas) y los **festivos** autonómicos y locales.
4. Revise el catálogo de **tipos de trámite** y el **calendario fiscal** del ejercicio.
5. Actualice el registro de actividades de tratamiento (art. 30 RGPD) y, si la aplicación se aloja en un proveedor, firme el contrato de encargado del tratamiento (art. 28 RGPD).
6. VERI*FACTU: la aplicación genera la huella encadenada de cada factura, pero **no envía los registros a la AEAT ni imprime el código QR**. Antes de la fecha de obligación debe integrarse con un sistema informático de facturación que cumpla el RD 1007/2023, o usar uno certificado.
