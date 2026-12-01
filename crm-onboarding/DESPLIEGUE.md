# Despliegue del CRM de onboarding cuando exista el tenant de Microsoft 365

Todo lo de esta carpeta está preparado **sin tenant**. Esta guía dice, en orden, cómo volcarlo cuando se contrate Microsoft 365. Tiempo estimado: una mañana para los pasos 1 a 5 y otra para los flujos de los pasos 6 a 9.

| Pieza | Archivo | Se vuelca con |
|---|---|---|
| Lista **Clientes** (KYC + RGPD) | `sharepoint/Crear-ListaClientes.ps1` | Script PnP PowerShell |
| Formulario de alta | `forms/Formulario_Alta_Cliente.md` | A mano en Forms (30 min) |
| Aviso RGPD por capas | `rgpd/Aviso_RGPD_primera_capa.md` | Texto en Forms + página web |
| Presupuesto y hoja de encargo | `plantillas-word/*.docx` | Subir a SharePoint |
| Guía de gastos deducibles | `guias/Gastos_deducibles_autonomo.md` | Subir a SharePoint como página o PDF |
| Flujos de Power Automate | Este documento, pasos 6 a 9 | A mano en Power Automate |

---

## Paso 0. Qué contratar

| Necesidad | Licencia | Por qué |
|---|---|---|
| Correo, SharePoint, Forms, Teams, Power Automate estándar | Microsoft 365 Business Standard o Business Premium | Business Premium añade Intune y Defender, útiles para el art. 32 RGPD (portátiles cifrados y gestionados). |
| Rellenar las plantillas Word desde un flujo | **Power Automate Premium** (por usuario), al menos para quien sea propietario de los flujos de los pasos 7 | El conector Word Online (Business) es **Premium**. |
| Shine | La que ya tiene | Se enlaza por la columna `CodigoShine`. |

Comprobar los precios y la disponibilidad de las licencias en el momento de contratar.

**Al crear el tenant:** elija **España** como país (determina la ubicación de los datos en la UE) y active la autenticación multifactor para todas las cuentas (valores predeterminados de seguridad de Entra ID o acceso condicional en Business Premium).

## Paso 1. Preparar el equipo y la app de PnP (una sola vez)

Siga los pasos 1 a 4 de [`../sharepoint-script/INSTRUCCIONES.md`](../sharepoint-script/INSTRUCCIONES.md): PowerShell 7.4+, módulo PnP.PowerShell, registro de la app en Entra ID (guarde el *Client ID*) y copia de los scripts. Sirve para los dos scripts del repositorio.

## Paso 2. Crear los sitios de SharePoint

1. Centro de administración de SharePoint > **Sitios activos** > **Crear** > *Sitio de grupo*.
2. Cree el sitio **Clientes** (privado). Miembros: solo quienes gestionan altas y la dirección.
3. Si aún no existe, cree el sitio **Expedientes** del script anterior.

Se recomienda un sitio separado para Clientes porque contiene la documentación de diligencia debida, cuyo acceso debe restringirse a partir del quinto año (art. 25.1 Ley 10/2010) y limitarse a quien la necesita (arts. 25.2 y 32 RGPD).

## Paso 3. Crear la lista Clientes

```powershell
cd C:\Scripts\SharePoint
.\Crear-ListaClientes.ps1 -SiteUrl "https://SUDESPACHO.sharepoint.com/sites/Clientes" -ClientId "SU-CLIENT-ID" -WhatIf
.\Crear-ListaClientes.ps1 -SiteUrl "https://SUDESPACHO.sharepoint.com/sites/Clientes" -ClientId "SU-CLIENT-ID" -RestringirPermisos -GrupoAcceso "equipo-clientes@sudespacho.es"
```

- La primera línea simula; la segunda crea la lista con 43 columnas y 7 vistas.
- Si `-GrupoAcceso` da error con un grupo de Microsoft 365, ejecute sin ese parámetro y dé el permiso desde la lista: ⚙️ > *Configuración de la lista* > *Permisos para esta lista* > *Conceder permisos*.
- Para deshacer: `Revertir-ListaClientes.ps1` (envía a la papelera, y se niega si hay clientes).

Comprobación: en el sitio aparece **Clientes** con la vista *Altas en curso*. Cree un cliente de prueba a mano y bórrelo.

## Paso 4. Publicar el aviso de privacidad (segunda capa)

1. Rellene los corchetes de [`rgpd/Aviso_RGPD_primera_capa.md`](rgpd/Aviso_RGPD_primera_capa.md).
2. Publique la segunda capa en la web del despacho (o como página pública). Copie la URL.
3. Comprobar antes de publicar los dos avisos marcados en el apartado 5 del documento (Decisión (UE) 2023/1795 y uso de IA).

## Paso 5. Crear el formulario de alta

Siga [`forms/Formulario_Alta_Cliente.md`](forms/Formulario_Alta_Cliente.md). Créelo **desde el grupo del sitio Clientes** (Forms > *Mis grupos*), no desde una cuenta personal, para que no se pierda si esa persona deja el despacho. Pegue en la pregunta 26 la URL del paso 4.

## Paso 6. Flujo «Alta de cliente» (Forms → lista Clientes)

Power Automate > *Crear* > *Flujo de nube automatizado*.

| # | Acción | Configuración |
|---|---|---|
| 1 | **Microsoft Forms – Cuando se envía una respuesta nueva** | Formulario: *Alta de cliente*. |
| 2 | **Microsoft Forms – Obtener los detalles de la respuesta** | Id. de respuesta del paso 1. |
| 3 | **SharePoint – Obtener elementos** (lista *Contadores*, la del flujo de expedientes) y **Actualizar elemento** | Siguiente número CLI-AAAA-NNNN. *Configuración* del desencadenador: **control de simultaneidad = 1** para que no se repitan números. |
| 4 | **SharePoint – Crear elemento** en *Clientes* | Cada pregunta a su columna según la tabla del formulario. Además: `EstadoOnboarding` = *Solicitud recibida*; `InfoRGPDEntregada` = Sí; `FechaInfoRGPD` = fecha de envío; `VersionAvisoRGPD` = *v1-2026-12*; `ConsentComercial` = `equals(pregunta28,'Sí, deseo recibirlos')`; si es Sí, `FechaConsentimiento` = fecha de envío y `CanalConsentimiento` = *Formulario web (Forms)*; `FechaAlta` = hoy. |
| 5 | **Condición** `EsPRP` distinto de *No* | Si sí: actualizar `NivelRiesgo` = *Alto* y lanzar **Aprobaciones – Iniciar y esperar una aprobación** a la dirección; guardar el resultado en `AutorizacionDireccion` (art. 14.5.b Ley 10/2010). |
| 6 | **Office 365 Outlook – Enviar correo** al cliente | Código de cliente, lista de documentos a aportar y enlace de **solicitud de archivos** a su carpeta (no por correo sin cifrar). |
| 7 | **Teams – Publicar mensaje** al responsable | Enlace al elemento nuevo. |

No automatice la decisión de admitir o rechazar al cliente: el nivel de riesgo lo fija una persona. Si algún día se automatiza, hay que informarlo en el aviso (art. 22 RGPD y art. 11.2 LOPDGDD).

## Paso 7. Flujos «Generar presupuesto» y «Generar hoja de encargo»

1. En el sitio Clientes cree la biblioteca **Plantillas** y suba los dos `.docx` **después** de sustituir el texto amarillo (ver [`plantillas-word/CAMPOS.md`](plantillas-word/CAMPOS.md)).
2. Flujo instantáneo **SharePoint – Para un elemento seleccionado** (lista Clientes), con entradas manuales para los campos del encargo (servicios, importes, forma de pago).
3. **Word Online (Business) – Rellenar una plantilla de Microsoft Word** (Premium): asigne cada control. La sección repetible `Servicios` recibe una matriz `[{ "Concepto": "...", "Periodicidad": "...", "Unidades": "...", "ImporteLinea": "..." }]`.
4. **SharePoint – Crear archivo** en la carpeta del cliente en *Expedientes*, y **Word Online – Convertir documento de Word a PDF**.
5. **Actualizar elemento**: `EstadoOnboarding` = *Presupuesto enviado* (o *Encargo firmado* al recibir la hoja firmada).

**Requisito previo en el flujo:** no generar la hoja de encargo si `IdentidadVerificada` o, en entidades, `TitularRealVerificado` están en No (arts. 3.1, 4.4 y 7.3 Ley 10/2010).

## Paso 8. Flujos de mantenimiento

| Flujo | Desencadenador | Qué hace | Base |
|---|---|---|---|
| **Revisión KYC** | Programado, lunes 8:00 | Busca clientes con `ProximaRevisionKYC` o `CaducidadDocId` en los próximos 30 días y avisa al responsable. | Art. 7.2 Ley 10/2010 (diligencia a clientes existentes en función del riesgo) |
| **Retirada del consentimiento** | Cuando se modifica un elemento | Si `FechaRetiradaConsent` tiene valor, pone `ConsentComercial` = No. | Art. 7.3 RGPD |
| **Fin de la relación** | Cuando se modifica un elemento | Si `FechaBaja` tiene valor y `ConservarHasta` está vacío: `ConservarHasta` = `addToTime(FechaBaja, 10, 'Year')`. | Art. 25.1 Ley 10/2010 |
| **Supresión** | Programado, mensual | Lista los clientes de la vista *Pendientes de supresión* y avisa a la dirección para bloquear o suprimir. | Art. 5.1.e RGPD; art. 32 LOPDGDD |

## Paso 9. Documentación obligatoria que no es técnica

Antes de dar de alta el primer cliente real:

1. **Análisis de riesgo por escrito y política expresa de admisión de clientes** (art. 7.1, párrafo segundo, y art. 26 de la Ley 10/2010; el art. 14.5.a remite a ella). Debe decir qué es riesgo bajo, medio y alto y cada cuánto se revisa (las opciones de `ProximaRevisionKYC` son una sugerencia).
2. **Registro de actividades de tratamiento** (art. 30 RGPD): añadir *Gestión de clientes y diligencia debida* (base: art. 6.1.b y c) y *Comunicaciones comerciales* (base: art. 6.1.a).
3. **Contratos de encargado** con Microsoft (los *Data Protection Addendum* de los Términos de Producto se aceptan al contratar) con Shine y con **Anthropic** por Claude: plan profesional o de empresa con contrato de encargado (DPA) que incluya cláusulas contractuales tipo y excluya el entrenamiento con datos del despacho; nunca cuentas personales o gratuitas (art. 28 y art. 46.2.c RGPD; Anexo I, apartado 5, de la hoja de encargo).

## Paso 10. Prueba completa

- [ ] Responder el formulario como persona física y como sociedad (dos respuestas).
- [ ] Ver que se crean dos clientes con código consecutivo y la información RGPD marcada.
- [ ] Responder *Sí* en la pregunta de PRP: debe llegar la aprobación a la dirección.
- [ ] Generar un presupuesto y comprobar el PDF (importes, IVA, retención, fuero).
- [ ] Intentar generar la hoja de encargo con la identidad sin verificar: el flujo debe pararse.
- [ ] Poner una fecha de baja: `ConservarHasta` debe quedar a 10 años.
- [ ] Borrar los clientes de prueba.

## A tener en cuenta en 2027

El **Reglamento (UE) 2024/1624**, de prevención del blanqueo de capitales, será aplicable a partir del **10 de julio de 2027** (art. 90) y sustituirá en buena parte las reglas de diligencia debida de la Ley 10/2010. Revisar entonces los campos KYC de la lista y el formulario.

## Base legal comprobada (01/12/2026)

| Norma | Fuente | Artículos |
|---|---|---|
| Ley 10/2010, prevención del blanqueo de capitales | BOE-A-2010-6737 (consolidado; art. 2 en redacción del RDL 25/2026, vigente desde 01/10/2026) | 2.1.m, 3, 4, 5, 7, 14, 25 |
| Reglamento (UE) 2016/679 (RGPD) | EUR-Lex 32016R0679 | 6, 7, 13, 22, 28, 30, 32, 33 |
| LO 3/2018 (LOPDGDD) | BOE-A-2018-16673 | 11, 32 |
| Ley 34/2002 (LSSI-CE) | BOE-A-2002-13758 | 21 |
| Reglamento (UE) 2024/1624 | EUR-Lex 32024R1624 | 90 |
| Código Civil | BOE-A-1889-4763 | 1544, 1709, 1711, 1726, 1732 |
