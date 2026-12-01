# Plantillas Word del CRM: campos y uso

| Archivo | Para qué |
|---|---|
| `Plantilla_Presupuesto.docx` | Presupuesto de servicios. Estado del cliente: *Presupuesto enviado*. |
| `Plantilla_Hoja_de_Encargo.docx` | Contrato de arrendamiento de servicios con mandato para actuar ante terceros, más el **Anexo I de encargado del tratamiento** (art. 28 RGPD). Estado: *Encargo firmado*. |

Las dos se generan con [`../herramientas/generar_plantillas_word.py`](../herramientas/generar_plantillas_word.py). Si se cambia un texto, mejor editar el script y regenerar, para que el repositorio y los archivos coincidan.

## Antes de usarlas (una sola vez)

1. Abra cada plantilla en Word y sustituya el **texto resaltado en amarillo** por los datos fijos del despacho: nombre, NIF, domicilio, firmante, correo y enlace de privacidad, y datos del seguro de responsabilidad civil. Quite el resaltado.
2. Revise el texto de las cláusulas con el criterio del despacho (sobre todo honorarios, actualización por IPC, preaviso de 30 días y plazo de 48 horas para notificar brechas).
3. Guárdelas en la biblioteca **Plantillas** del sitio de SharePoint (ver [DESPLIEGUE.md](../DESPLIEGUE.md), paso 6).

## Controles de contenido

Cada control tiene **título y etiqueta iguales**. Power Automate los muestra por ese nombre en la acción *Rellenar una plantilla de Microsoft Word* (conector Word Online (Business), que es **Premium**). Los tipos usados son los que admite esa acción: texto sin formato, lista desplegable y sección repetible.

### Del cliente (columna de la lista Clientes)

| Control | Columna | Presupuesto | Encargo |
|---|---|:-:|:-:|
| `Title` | Nombre o razón social | ✓ | ✓ |
| `NIFCliente` | NIF/NIE/CIF | ✓ | ✓ |
| `CodigoCliente` | Código cliente | ✓ | |
| `Domicilio`, `CodigoPostal`, `Municipio` | Domicilio… | ✓ | ✓ |
| `Provincia` | Provincia | ✓ | |
| `Representante`, `NIFRepresentante` | Representante / administrador | ✓ | ✓ |
| `EmailCliente`, `TelefonoCliente` | Correo, teléfono | ✓ | |

### Del encargo (los rellena quien prepara el documento)

| Control | Tipo | Notas |
|---|---|---|
| `NumPresupuesto` | Texto | PRE-AAAA-NNNN. Mismo contador que los expedientes (lista *Contadores*). |
| `NumEncargo` | Texto | ENC-AAAA-NNNN. |
| `FechaPresupuesto`, `ValidoHasta`, `FechaEncargo`, `FechaInicio` | Texto | Formato dd/mm/aaaa: `formatDateTime(utcNow(),'dd/MM/yyyy')`. |
| `LugarFirma` | Texto | |
| `CalidadRepresentante` | Texto | Administrador único, apoderado… |
| `DescripcionEncargo` | Texto | |
| `Servicios` | **Sección repetible** | Una fila por servicio con `Concepto`, `Periodicidad`, `Unidades`, `ImporteLinea`. En Power Automate se pasa como matriz JSON. |
| `BaseImponible` | Texto | Suma de `ImporteLinea`. |
| `TipoIVA` | Lista | 21 % (art. 90 LIVA) o *Exento*. |
| `CuotaIVA` | Texto | Base × tipo. |
| `TipoRetencion` | Lista | 15 %, 7 % o *No procede* (art. 95.1 RIRPF). Solo si el cliente es retenedor y el despacho factura como profesional persona física. |
| `ImporteRetencion` | Texto | Base × tipo. |
| `TotalPresupuesto` | Texto | Base + IVA − retención. |
| `FormaPago` | Texto | |
| `Duracion` | Lista | Anual prorrogable o puntual. |
| `ClausulaFuero` | Lista | **Con consumidores, siempre «domicilio del Cliente»** (art. 54.2 LEC). |
| `TratamientosEncargo`, `CategoriasInteresados`, `TiposDatos` | Texto | Anexo I, art. 28.3 RGPD. |
| `CategoriasEspeciales` | Lista | Sí (laboral: bajas, cuotas sindicales) / No. Art. 9 RGPD. |
| `AutorizaIA` | Lista | Anexo I, apartado 5 (Microsoft 365 Copilot y Claude, de Anthropic): autoriza IA / solo con datos anonimizados o seudonimizados / no autoriza. Es la instrucción documentada del Cliente (art. 28.3.a RGPD). Guárdela también en la ficha del cliente. |

## Base legal de la hoja de encargo (comprobada en el BOE consolidado el 01/12/2026)

| Cláusula | Norma |
|---|---|
| Naturaleza: arrendamiento de servicios | Art. 1544 Código Civil |
| Actuación ante terceros: mandato retribuido | Arts. 1709 y 1711 (se presume retribuido si es la profesión del mandatario) Código Civil |
| Responsabilidad del mandatario por dolo y culpa | Art. 1726 Código Civil |
| Extinción del mandato | Art. 1732 Código Civil |
| Diligencia debida y conservación | Ley 10/2010, arts. 2.1.m, 3, 4, 5, 7.3 y 25 |
| Fuero con consumidores | Art. 54.2 Ley 1/2000, de Enjuiciamiento Civil |
| Tipo de IVA | Art. 90 Ley 37/1992 |
| Retención IRPF profesionales | Art. 95.1 Reglamento del IRPF (RD 439/2007) |
| Anexo I: contenido mínimo del contrato de encargado | Art. 28.2, 28.3 (letras a a h), 28.4 y 28.10 RGPD |
| Notificación de brechas del encargado al responsable | Art. 33.2 RGPD («sin dilación indebida»; el plazo de 48 h es pacto contractual) |
| Bloqueo de los datos al terminar | Art. 32 LOPDGDD |
| Anexo I, apdo. 5 (IA): el Despacho como responsable del despliegue | Art. 3.4 Reglamento (UE) 2024/1689 (RIA), versión consolidada de 27/07/2026 |
| IA: revisión humana y sin decisiones automatizadas | Art. 22 RGPD |
| IA: exclusión de usos de alto riesgo en el ámbito laboral | Art. 6.2 y anexo III, punto 4, RIA; obligaciones aplicables desde el 02/12/2027 (art. 113.c.i RIA) |
| IA: datos fuera de la UE y evaluación de impacto | Arts. 44 a 46 y 35 RGPD |

**Pendiente de revisión por el despacho:** si alguna persona del despacho actúa como abogado, el encargo queda además sujeto al Estatuto General de la Abogacía y al secreto profesional del art. 542.3 LOPJ, y conviene adaptar la cláusula 8.
