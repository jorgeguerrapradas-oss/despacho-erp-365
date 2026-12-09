# Puesta en marcha como aplicación

Esta guía deja la aplicación funcionando en Internet con HTTPS, instalable en ordenadores y móviles como una app, con copias de seguridad diarias.

## 1. Qué se obtiene

- **Una sola dirección web** (por ejemplo `https://gestion.midespacho.es`) que sirve la aplicación y su API.
- **App instalable (PWA)**:
  - En Chrome o Edge, en Windows y Mac, aparece el botón **"Instalar app"** en la barra superior (o el icono de instalar en la barra de direcciones). Se abre en su propia ventana, con icono en el escritorio y en la barra de tareas.
  - En Android: menú ⋮ → *Instalar aplicación*.
  - En iPhone/iPad: Safari → Compartir → *Añadir a pantalla de inicio*.
- **Sin datos en el dispositivo**: el service worker solo guarda la "carcasa" de la app (diseño e iconos). Las respuestas de la API, con datos de clientes, nunca se guardan en caché (arts. 5.1.c, 5.1.f y 32 RGPD). Sin conexión, la app muestra un aviso y no permite trabajar.
- **Actualizaciones automáticas**: al publicar una versión nueva, la app avisa con "Hay una versión nueva · Actualizar ahora".

## 2. Dónde alojarla

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **VPS en España** (p. ej. Clouding.io, Arsys) | Datos en España con un proveedor español y contrato de encargado en español. Sin transferencias internacionales. | Coste mensual algo mayor que otros proveedores de la UE. |
| **VPS en la UE** (p. ej. Hetzner, OVHcloud) | Muy económico. Datos en la UE. | Soporte y contrato en inglés o francés. |
| **Servidor en la oficina** (PC o NAS con Docker) | Sin cuota mensual. | Necesita IP fija o DNS dinámico y abrir puertos 80 y 443. Depende de la luz y la línea del despacho. Las copias externas quedan a su cargo. |

Requisitos mínimos del servidor: 2 vCPU, 4 GB de RAM y 40 GB de disco, con Ubuntu 24.04 LTS. Consulte la tarifa vigente en la web del proveedor antes de contratar.

**Requisitos legales del alojamiento:**
- **Contrato de encargado del tratamiento** por escrito con el proveedor (art. 28.3 y 28.9 RGPD). Los proveedores profesionales lo ofrecen como DPA o "contrato de encargo" en su panel.
- **Alojamiento dentro del EEE**, para evitar las transferencias internacionales de los arts. 44 a 46 RGPD.
- **Actualizar el registro de actividades de tratamiento** con el nuevo encargado (art. 30 RGPD).
- **Secreto profesional y deber de confidencialidad**: art. 5 LOPDGDD y, en asuntos con abogado, art. 542.3 LOPJ.

## 3. Instalación paso a paso (VPS con Ubuntu)

1. **Dominio:** cree un registro DNS de tipo **A**, por ejemplo `gestion.midespacho.es`, que apunte a la IP del servidor.
2. **Docker:** entre por SSH y ejecute:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. **Código:** clone el repositorio privado. Use una *deploy key* de solo lectura de GitHub, no su contraseña.
   ```bash
   git clone git@github.com:jorgeguerrapradas-oss/despacho-erp-365.git
   cd despacho-erp-365/saas/despliegue
   cp .env.example .env
   nano .env
   ```
   Complete en `.env`:
   - `DOMINIO`
   - `POSTGRES_PASSWORD`: generar con `openssl rand -base64 32`
   - `ENCRYPTION_KEY`: generar con `openssl rand -hex 32`
   - Datos del primer administrador (`ADMIN_EMAIL`, `ADMIN_NOMBRE`, `ADMIN_PASSWORD`) y del despacho.

   Proteja el archivo:
   ```bash
   chmod 600 .env
   ```
   **Guarde `ENCRYPTION_KEY` también en un lugar seguro fuera del servidor**, por ejemplo un gestor de contraseñas. Sin esa clave no se pueden descifrar los IBAN ni los números de afiliación.
4. **Arranque:**
   ```bash
   docker compose up -d --build
   ```
   Caddy obtiene y renueva solo el certificado HTTPS de Let's Encrypt.
5. **Inicialización**, una sola vez. Crea las tablas, los catálogos (trámites con su base legal, modelos fiscales, calendario fiscal del año actual y el siguiente) y el primer administrador. **No carga datos de demostración.**
   ```bash
   docker compose run --rm app node server/dist/inicializar.js
   ```
   Después, borre de `.env` las líneas `ADMIN_PASSWORD` y similares.
6. **Primer acceso:** abra `https://SU-DOMINIO`, entre como administrador y complete:
   - **Administración → Despacho:** datos fiscales, IBAN y serie de facturas.
   - **Administración → Avisos y festivos:** festivos autonómicos y locales. Solo vienen cargados los nacionales.
   - **Empleados:** cree un usuario por persona con su rol. No comparta cuentas: art. 32 RGPD, trazabilidad.
7. **Instalación en los equipos:** en cada ordenador o móvil, abra la dirección y pulse **"Instalar app"**.

## 4. Copias de seguridad

- **Copia diaria automática:** el servicio `copias` la hace a las 02:30 (hora de Madrid) en `despliegue/copias/`. Incluye la base de datos, los documentos y las sumas SHA-256. Se conservan 35 días por defecto.
- **Copia manual:**
  ```bash
  docker compose exec copias /bin/sh /copias.sh ahora
  ```
- **Copia fuera del servidor (obligatoria):** sincronice la carpeta `copias/` con un almacenamiento externo cifrado, por ejemplo con `rclone` a OneDrive o SharePoint del despacho, o al almacenamiento de objetos del proveedor. Una copia que está solo en el mismo servidor no protege ante su pérdida (art. 32.1.b y c RGPD).
- **Restauración de prueba:** hágala al menos una vez al trimestre y anótela. El art. 32.1.d RGPD exige verificar periódicamente la eficacia de las medidas.
  ```bash
  docker compose exec -T db pg_restore --clean --if-exists --no-owner -U despacho -d despacho < copias/bd-AAAAMMDD-HHMMSS.dump
  docker compose run --rm -v "$PWD/copias:/copias" --entrypoint sh app -c 'tar -xzf /copias/documentos-AAAAMMDD-HHMMSS.tar.gz -C /datos'
  ```

## 5. Actualizar a una versión nueva

```bash
cd despacho-erp-365 && git pull
cd saas/despliegue && docker compose up -d --build
```

Las migraciones de base de datos se aplican solas al arrancar. Los usuarios verán el aviso "Hay una versión nueva".

## 6. Seguridad del servidor (mínimos)

- **Cortafuegos:**
  ```bash
  ufw allow 22,80,443/tcp && ufw enable
  ```
  La base de datos no publica ningún puerto.
- **SSH:** acceso solo con clave (`PasswordAuthentication no`).
- **Actualizaciones automáticas de Ubuntu:**
  ```bash
  apt install unattended-upgrades
  ```
- **Brechas de seguridad:** ante una brecha, notifíquela a la AEPD en 72 horas (art. 33 RGPD) y, si hay alto riesgo, a los afectados (art. 34 RGPD). El registro de auditoría de la app (Administración → Auditoría) ayuda a reconstruir lo ocurrido.

## 7. Limitaciones antes del uso real

- **Facturación y VERI\*FACTU:** la app calcula la huella encadenada, pero **no envía los registros a la AEAT ni imprime el código QR**. Tampoco tiene la *declaración responsable* del productor del sistema exigida por el art. 13 del RD 1007/2023, en relación con el art. 29.2.j) de la LGT.
  - Las fechas de obligación son el 1/1/2027 para contribuyentes del Impuesto sobre Sociedades y el 1/7/2027 para el resto (RDL 15/2025).
  - Hasta completar esa parte, emita las facturas oficiales con un sistema adaptado (por ejemplo Shine) y use el módulo de facturación de la app como control interno.
- **Envío de correo y WhatsApp:** no está integrado. Las comunicaciones se registran y el correo se abre con el cliente de correo del equipo.
