# Arquitectura, modelo de datos y navegación

## 1. Arquitectura

```
Navegador (React + TypeScript + Tailwind)
   │  HTTPS · cookie de sesión httpOnly + cabecera anti-CSRF
   ▼
API REST /api (Node.js + Express 5 + TypeScript)
   ├─ autenticación y sesiones · control de acceso por perfil, departamento y expediente
   ├─ validación (zod) · errores en español · auditoría de accesos y cambios
   ├─ automatizaciones (al crear o cambiar expedientes, y tarea diaria a las 07:00)
   ├─ generación de PDF (pdfkit) y Excel (exceljs)
   ▼
PostgreSQL 16 ──── almacén de documentos en disco (STORAGE_DIR, fuera de la web)
```

- **Monorepositorio** `saas/` con dos espacios de trabajo: `server` (API) y `web` (interfaz). En producción la API sirve la web compilada desde el mismo origen.
- **Módulos de la API** (`server/src/routes`): `auth`, `usuarios`, `maestros`, `clientes`, `expedientes`, `documentos`, `tareas`, `calendario`, `notificaciones`, `comunicaciones`, `laboral`, `vehiculos`, `fiscal`, `facturacion`, `dashboard`, `busqueda`, `informes` y `admin`. Todos comparten la misma base de datos y las mismas funciones de permisos (`lib/auth.ts`), auditoría (`lib/auditoria.ts`) y automatización (`lib/automatizaciones.ts`).
- **Preparada para integraciones:** API JSON documentada por rutas; tabla `comunicaciones` con tipo y dirección para conectar después el correo (Microsoft Graph) y WhatsApp Business; facturas con huella encadenada y datos fijados al emitir para conectar un sistema VERI*FACTU o un programa de contabilidad (por ejemplo, Shine).

## 2. Modelo de datos

| Área | Tablas | Relaciones principales |
|---|---|---|
| Organización | `departamentos`, `usuarios`, `sesiones`, `configuracion`, `contadores` | usuario → departamento |
| Clientes | `clientes`, `consentimientos` | un cliente tiene expedientes en varios departamentos |
| Expedientes | `expedientes`, `expediente_colaboradores`, `actuaciones` (línea temporal), `tipos_tramite`, `documentos_requeridos` | expediente → cliente, departamento, tipo de trámite, responsable, trabajador o vehículo |
| Laboral | `trabajadores` | trabajador → empresa (cliente) |
| Tráfico | `vehiculos` | vehículo → cliente; vehículo ← varios expedientes |
| Fiscal | `obligaciones_fiscales`, `calendario_fiscal`, `cliente_obligaciones`, `presentaciones_fiscales` | presentación → obligación del cliente + periodo del calendario + expediente |
| Documentos | `documentos` (versiones por `grupo_id`, huella SHA-256, etiquetas, caducidad, plantillas) | documento → cliente, expediente, vehículo o trabajador |
| Trabajo | `tareas`, `tarea_comentarios`, `vencimientos`, `vencimiento_destinatarios`, `notificaciones` | tarea y vencimiento → expediente y cliente; avisos → varios empleados |
| Económico | `presupuestos`, `facturas`, `lineas_documento`, `cobros`, `gastos`, `conceptos_facturacion` | factura → cliente y, si procede, expediente |
| Comunicaciones | `comunicaciones` | → cliente y expediente |
| Control | `auditoria`, `ejecuciones_automatizacion` | |

Numeración automática y atómica (`contadores`): clientes `CLI-00001`, expedientes `LAB-2026-00001` (por departamento y año), presupuestos `P2026-00001` y facturas `F2026-00001` (se asigna al emitir; las rectificativas usan la serie `R`).

## 3. Navegación

| Menú | Contenido |
|---|---|
| Panel de control | Indicadores (clientes activos, expedientes abiertos, pendientes, finalizados, bloqueados, fuera de plazo, trámites que vencen, tareas, documentación pendiente, facturas pendientes), gráficos, vencimientos críticos, calendario, carga por empleado y actividad reciente. Cada indicador abre el listado filtrado. |
| Clientes | Listado con filtros y ficha con pestañas: datos generales, expedientes, documentación, facturación, comunicaciones, tareas, histórico, trabajadores, vehículos, obligaciones fiscales y protección de datos. |
| Expedientes | Listado con filtros avanzados y ficha: estado, documentación requerida, documentos, tareas, plazos y recordatorios, comunicaciones, línea temporal y facturación. Acciones: editar, duplicar, archivar o desarchivar, exportar a PDF, facturar y solicitar documentación. |
| Laboral | Expedientes, trabajadores, contratos que vencen, calendario y catálogo de trámites. |
| Fiscal y contable | Expedientes, control de presentaciones (pendiente → recibida → revisada → presentada), calendario fiscal configurable, obligaciones por cliente y modelos. |
| Gestión administrativa | Expedientes con administración, organismo, registro, presentación, plazo de resolución y notificación; plazos administrativos. |
| Tráfico y vehículos | Expedientes, vehículos, ITV próximas y ficha de vehículo con su histórico de expedientes. |
| Calendario | Mes o listado de todos los vencimientos, citas y tareas, con avisos configurables y destinatarios. |
| Tareas | Kanban (arrastrar y soltar) y listado. |
| Documentos | Todos, carpetas automáticas por cliente y expediente, pendientes de recibir, caducados y plantillas. |
| Comunicaciones | Historial con filtros. |
| Facturación | Resumen económico, facturas, presupuestos, gastos y conceptos. |
| Informes | 10 informes con gráfico y exportación a Excel y PDF. |
| Empleados | Equipo, perfiles y carga de trabajo. |
| Administración | Sistema y automatizaciones, datos del despacho, departamentos y colores, tipos de trámite, avisos y festivos, auditoría, sesiones y protección de datos. |

Buscador global (Ctrl+K) de clientes, expedientes, documentos, vehículos y trabajadores, y campana de notificaciones.

## 4. Seguridad y protección de datos

| Medida | Implementación | Base legal |
|---|---|---|
| Autenticación segura | Contraseñas con bcrypt (coste 12), mínimo 10 caracteres con mayúsculas, minúsculas y números; bloqueo 15 min tras 5 intentos fallidos; cambio obligatorio de la contraseña inicial. | Art. 32.1 RGPD |
| Gestión de sesiones | Cookie httpOnly y SameSite=strict con token aleatorio (solo se guarda su hash); cierre por inactividad (30 min, con aviso previo) y caducidad máxima (12 h); el usuario y el administrador pueden cerrar sesiones. | Art. 32.1.b RGPD |
| Control de acceso | Cinco perfiles (administrador, director, responsable, empleado, consulta); permisos por departamento y por expediente (responsable y colaboradores); expedientes de acceso restringido; documentos confidenciales. | Arts. 5.1.f, 25 y 32 RGPD; art. 5 LOPDGDD (confidencialidad) |
| Registro de accesos y modificaciones | Tabla `auditoria` (consultas de fichas, cambios, descargas, exportaciones, accesos denegados), sin datos sensibles en el detalle; línea temporal por expediente y cliente. | Arts. 5.2 y 32.1.d RGPD |
| Cifrado de información sensible | IBAN y número de afiliación a la Seguridad Social cifrados con AES-256-GCM; se muestran enmascarados a quien no tiene permiso. | Art. 32.1.a RGPD |
| Protección de documentos | Almacenamiento fuera de la carpeta pública, descarga solo con sesión y permiso, huella SHA-256 y control de versiones. | Art. 32 RGPD |
| Copias de seguridad | `scripts/copia-seguridad.sh` y `scripts/restaurar.sh`. | Art. 32.1.c RGPD |
| Conservación y supresión | Política configurable; bloqueo de datos (solo accesibles por el administrador) y anonimización tras los plazos; se impide anonimizar con facturas aún sujetas a conservación. | Art. 5.1.e RGPD; art. 32 LOPDGDD; art. 30 Código de Comercio; arts. 66 y 70 LGT; art. 25 Ley 10/2010 |
| Consentimientos | Registro con finalidad, medio, fecha, usuario y revocación. | Arts. 6.1.a y 7 RGPD |

## 5. Base legal aplicada en las reglas de negocio

Textos vigentes comprobados en el BOE consolidado.

| Regla | Norma |
|---|---|
| Cómputo de plazos administrativos en días hábiles (sin sábados, domingos ni festivos) y traslado al siguiente hábil | Art. 30 Ley 39/2015 (LPAC) |
| Plazo de subsanación de 10 días al pasar un expediente a «subsanación» | Art. 68.1 LPAC |
| IVA trimestral: 1-20 de abril, julio y octubre; 4T hasta el 30 de enero | Art. 71.4 RD 1624/1992 (RIVA) |
| Retenciones (111, 115): primeros 20 días naturales de abril, julio, octubre y enero; mensual, primeros 20 días de cada mes | Art. 108.1 RD 439/2007 (RIRPF) |
| Pagos fraccionados IRPF (130): 1-20 de abril, julio y octubre; 4T del 1 al 30 de enero | Art. 111.1 RIRPF |
| Retención del 15 % (7 % en inicio de actividad) en facturas de actividades profesionales | Art. 101.5 Ley 35/2006 (LIRPF) |
| Contenido obligatorio de la factura y numeración correlativa; se impide emitir sin domicilio o NIF del destinatario | Art. 6 RD 1619/2012 |
| Factura rectificativa en serie propia, con referencia a la rectificada y motivo; las emitidas no se modifican ni eliminan | Arts. 6.1.a y 15 RD 1619/2012 |
| Suplidos fuera de la base imponible del IVA | Art. 78.Tres.3.º Ley 37/1992 (LIVA) |
| No se admiten cobros en efectivo de 1.000 € o más con empresarios o profesionales | Art. 7 Ley 7/2012 |
| Preaviso de 15 días en contratos temporales de más de un año | Art. 49.1.c ET |
| Comunicación del contrato al SEPE en 10 días | Art. 8.3 ET |
| Bajas y variaciones de datos en la Seguridad Social: 6 días naturales | Art. 32 RD 84/1996 (redacción vigente desde el 1/8/2026) |
| Transferencia de vehículos: el vendedor notifica en 10 días y el comprador solicita el cambio de titularidad en 30 | Art. 32 RD 2822/1998 (Reglamento General de Vehículos) |
| Alegaciones en procedimiento sancionador de tráfico: 20 días naturales | Art. 95 RDL 6/2015 (LSV) |
| Periodicidad de la ITV | Art. 6 RD 920/2017 |
| Recurso de reposición tributario: un mes | Art. 223 Ley 58/2003 (LGT) |

## 6. Límites conocidos y siguientes pasos

- **VERI*FACTU:** las facturas guardan una huella SHA-256 encadenada, la fecha del registro y los datos del destinatario fijados al emitir (RD 1007/2023 y Orden HAC/1177/2024), pero la aplicación **no remite los registros a la AEAT ni genera el QR**. El RDL 15/2025 aplazó la obligación al 1/1/2027 para los contribuyentes del Impuesto sobre Sociedades y al 1/7/2027 para el resto; antes de esa fecha hay que integrar un sistema que cumpla el reglamento o un programa certificado.
- **Correo y WhatsApp Business:** las comunicaciones se registran manualmente. La integración (Microsoft Graph y la API de WhatsApp Business) requiere credenciales del despacho y el consentimiento del cliente cuando proceda.
- **Festivos:** se cargan los nacionales de 2026 y 2027; hay que añadir los autonómicos y locales en Administración.
- **Plazos fiscales:** son los generales; revise cada año la orden de modelos y las prórrogas y ajuste el calendario (los cambios se propagan a expedientes y avisos).
- **Integración con Shine:** los clientes y las facturas tienen identificadores estables para una exportación o sincronización posterior.
- **Firma electrónica y presentación telemática** ante las administraciones no están integradas: el expediente registra el número de registro o CSV y el justificante.
