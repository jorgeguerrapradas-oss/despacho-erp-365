# Formulario de alta de cliente (Microsoft Forms)

Definición pregunta a pregunta del formulario que el posible cliente rellena antes de la primera reunión. Cuando exista el tenant, se crea a mano en <https://forms.office.com> siguiendo esta tabla (Forms no permite importar formularios por script). Tiempo estimado: 30 minutos.

El flujo **Alta de cliente** de Power Automate (ver [DESPLIEGUE.md](../DESPLIEGUE.md), paso 5) copia cada respuesta a la lista **Clientes** usando la columna *Nombre interno* de esta tabla.

## Configuración del formulario

| Ajuste | Valor | Motivo |
|---|---|---|
| Título | *Alta de cliente – [Nombre del despacho]* | |
| Quién puede responder | **Cualquiera puede responder** | El cliente aún no tiene cuenta en el despacho. |
| Registrar nombre | No (no aplica con respuesta anónima) | |
| Una respuesta por persona | No | |
| Notificación por correo de cada respuesta | No | El aviso lo envía el flujo, con el código de cliente. |
| Recibo de respuesta | Sí (*Permitir que los encuestados guarden su respuesta*) | Le queda al cliente copia de la información RGPD aceptada. |
| Idioma | Español | |

**Documentos de identidad.** Forms solo admite subir archivos si quien responde inicia sesión en la organización, así que **no se piden copias del DNI ni de escrituras en el formulario**. El flujo envía al cliente un enlace de solicitud de archivos de OneDrive/SharePoint para que las suba, o se cotejan en la primera reunión. Esto cumple el art. 3.2 de la Ley 10/2010 (comprobar la identidad con documento fehaciente *antes* de iniciar la relación) y el art. 25.2 (guardar copia en soporte electrónico que garantice su integridad).

## Sección 1. Información sobre protección de datos (primera capa)

Elemento de tipo **Texto** (no pregunta) al principio del formulario, con el texto de [Aviso_RGPD_primera_capa.md](../rgpd/Aviso_RGPD_primera_capa.md), apartado *Texto para el formulario*. Debe verse **antes** de que se escriba ningún dato: el art. 13.1 RGPD exige informar *en el momento en que se obtengan* los datos.

## Sección 2. Tipo de cliente

| Nº | Pregunta | Tipo en Forms | Obligatoria | Opciones / validación | Nombre interno |
|---|---|---|---|---|---|
| 1 | ¿Solicita el servicio como persona física o en nombre de una empresa o entidad? | Elección | Sí | Persona física · Persona jurídica (sociedad, asociación, fundación…) · Entidad sin personalidad jurídica (comunidad de bienes, herencia yacente…) | `TipoPersona` |

**Bifurcación:** opción 1 → Sección 3A; opciones 2 y 3 → Sección 3B.

## Sección 3A. Persona física

| Nº | Pregunta | Tipo | Oblig. | Opciones / validación | Nombre interno |
|---|---|---|---|---|---|
| 2 | Nombre y apellidos | Texto | Sí | | `Title` |
| 3 | Tipo de documento de identidad | Elección | Sí | DNI · NIE / TIE · Pasaporte · Otro documento oficial | `TipoDocIdentidad` |
| 4 | Número del documento | Texto | Sí | | `NIFCliente` |
| 5 | Fecha de caducidad del documento | Fecha | Sí | | `CaducidadDocId` |
| 6 | Profesión o actividad | Texto | Sí | Ayuda: *si es autónomo, la actividad dada de alta* | `ActividadCliente` |

→ Ir a Sección 4.

## Sección 3B. Empresa o entidad

| Nº | Pregunta | Tipo | Oblig. | Opciones / validación | Nombre interno |
|---|---|---|---|---|---|
| 7 | Razón social o denominación | Texto | Sí | | `Title` |
| 8 | NIF de la entidad | Texto | Sí | | `NIFCliente` (y `TipoDocIdentidad` = *NIF de entidad*, lo pone el flujo) |
| 9 | Actividad principal | Texto | Sí | | `ActividadCliente` |
| 10 | Epígrafe de IAE o CNAE (si lo conoce) | Texto | No | | `EpigrafeIAE` |
| 11 | Nombre y apellidos de quien firma en nombre de la entidad | Texto | Sí | | `Representante` |
| 12 | NIF de quien firma | Texto | Sí | | `NIFRepresentante` |
| 13 | ¿En calidad de qué firma? | Elección | Sí | Administrador único · Consejero delegado · Apoderado · Otro | (va a `ObservacionesCli`) |
| 14 | Personas físicas que posean o controlen, directa o indirectamente, más del 25 % del capital o de los derechos de voto, o que controlen la entidad por otros medios. Indique nombre, NIF y porcentaje. Si no hay ninguna, escriba "Ninguna". | Texto largo | Sí | | `TitularReal` |

Ayuda de la pregunta 14: *La ley obliga al despacho a identificar al titular real de las sociedades clientes (art. 4 de la Ley 10/2010). Si nadie supera el 25 % ni controla la sociedad, se considera titular real al administrador.* Base: art. 4.2.b y b bis de la Ley 10/2010.

→ Ir a Sección 4.

## Sección 4. Contacto

| Nº | Pregunta | Tipo | Oblig. | Opciones / validación | Nombre interno |
|---|---|---|---|---|---|
| 15 | Correo electrónico | Texto | Sí | | `EmailCliente` |
| 16 | Teléfono | Texto | Sí | | `TelefonoCliente` |
| 17 | Domicilio (calle, número, piso) | Texto | Sí | | `Domicilio` |
| 18 | Código postal | Texto | Sí | Restricción: número | `CodigoPostal` |
| 19 | Municipio | Texto | Sí | | `Municipio` |
| 20 | Provincia | Texto | Sí | | `Provincia` |
| 21 | País | Texto | Sí | | `Pais` |

## Sección 5. Servicio solicitado

| Nº | Pregunta | Tipo | Oblig. | Opciones / validación | Nombre interno |
|---|---|---|---|---|---|
| 22 | ¿Qué servicios necesita? | Elección múltiple | Sí | Laboral · Fiscal · Contable · Civil · Mercantil · Herencias y sucesiones · Administrativo · Otros | `ServiciosSolicitados` |
| 23 | Cuéntenos brevemente qué necesita y con qué frecuencia (p. ej. "contabilidad e impuestos trimestrales de mi actividad de diseño", "herencia de mi padre") | Texto largo | Sí | | `PropositoRelacion` |

La pregunta 23 cubre el art. 5 de la Ley 10/2010 (*propósito e índole prevista de la relación de negocios*).

## Sección 6. Personas con responsabilidad pública

| Nº | Pregunta | Tipo | Oblig. | Opciones | Nombre interno |
|---|---|---|---|---|---|
| 24 | ¿Ocupa o ha ocupado en los últimos dos años usted (o, si es una empresa, alguno de sus titulares reales) un cargo público relevante, como miembro del Gobierno, parlamentario, alto cargo, alcalde o concejal de capital de provincia o de municipio de más de 50.000 habitantes, o directivo de partido político, sindicato u organización empresarial? ¿O es familiar o allegado de alguien que lo sea? | Elección | Sí | No · Sí, yo o un titular real · Sí, familiar o allegado | `EsPRP` |
| 25 | Si ha respondido que sí: indique el cargo y el origen de los fondos o del patrimonio con el que se pagarán los servicios | Texto largo | No | | `OrigenFondos` |

Base: art. 14 de la Ley 10/2010 (apartados 2, 3, 6 y 9). Si la respuesta es *Sí*, el flujo pone `NivelRiesgo` = *Alto* y pide autorización de la dirección (art. 14.5.b).

## Sección 7. Declaraciones y consentimientos

| Nº | Pregunta | Tipo | Oblig. | Opciones | Nombre interno |
|---|---|---|---|---|---|
| 26 | He leído la información básica sobre protección de datos de este formulario y la información adicional en [enlace a la segunda capa]. | Elección (una casilla) | Sí | *He leído la información* | `InfoRGPDEntregada` = Sí, `FechaInfoRGPD` = fecha de la respuesta, `VersionAvisoRGPD` = la versión publicada |
| 27 | Declaro que los datos facilitados son ciertos y que actúo por cuenta propia o, en su caso, en nombre de la entidad indicada. | Elección (una casilla) | Sí | *Lo declaro* | (va a `ObservacionesCli`) |
| 28 | ¿Desea recibir por correo electrónico boletines y novedades fiscales, laborales y contables del despacho? Puede darse de baja en cualquier momento. | Elección | Sí | **Sí, deseo recibirlos** · **No, gracias** | `ConsentComercial`, `FechaConsentimiento`, `CanalConsentimiento` = *Formulario web (Forms)* |

Reglas de diseño de la pregunta 28, con su base:

- **Pregunta separada y con las dos opciones visibles**, sin ninguna marcada por defecto. El consentimiento ha de ser una manifestación de voluntad libre, específica, informada e inequívoca mediante una clara acción afirmativa (art. 4.11 RGPD) y, si se recoge junto con otros asuntos, debe distinguirse claramente de ellos (art. 7.2 RGPD).
- **Obligatoria para responder, pero con la opción "No"**: así queda constancia de la elección sin condicionar el servicio a aceptar publicidad (art. 7.4 RGPD).
- Sin este consentimiento, el despacho solo puede enviar comunicaciones comerciales por correo a clientes con contrato previo, sobre servicios propios similares, y ofreciendo siempre la baja (art. 21.2 LSSI-CE).
- La prueba del consentimiento es la propia respuesta de Forms, que el flujo guarda en la lista con fecha y canal (art. 7.1 RGPD: el responsable debe poder demostrar que el interesado consintió).

## Mensaje de agradecimiento

> Gracias. Hemos recibido su solicitud y le escribiremos en un plazo de 48 horas laborables con su código de cliente y los documentos que necesitamos (copia de su documento de identidad y, si es una empresa, escrituras y poderes). No envíe documentos por correo electrónico sin cifrar: le enviaremos un enlace seguro.

## Qué hace el despacho después (resumen)

1. El flujo crea el cliente en la lista con estado *Solicitud recibida* y le asigna `CodigoCliente`.
2. Se cotejan los documentos (`IdentidadVerificada`, `TitularRealVerificado`, `PoderVerificado`) y se fija `NivelRiesgo`. Estado: *KYC verificado*. **Antes de este punto no se presta ningún servicio** (arts. 3.1 y 4.4 Ley 10/2010).
3. Se genera el presupuesto con la plantilla Word. Estado: *Presupuesto enviado*.
4. Se firma la hoja de encargo con el anexo de encargado del tratamiento. Estado: *Encargo firmado* → *Cliente activo*.
