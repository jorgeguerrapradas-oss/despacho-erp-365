# CRM de onboarding de clientes (Microsoft 365)

Alta de clientes sobre SharePoint + Forms + Power Automate, con diligencia debida de prevención del blanqueo (Ley 10/2010) y protección de datos (RGPD, LOPDGDD, LSSI-CE). **Preparado sin tenant**: todo se vuelca siguiendo [DESPLIEGUE.md](DESPLIEGUE.md).

| Fase | Carpeta / archivo | Contenido |
|---|---|---|
| 1. Onboarding | [`sharepoint/`](sharepoint/) | `Crear-ListaClientes.ps1` (43 columnas, 7 vistas, permisos restringidos opcionales) y `Revertir-ListaClientes.ps1`. |
| | [`forms/Formulario_Alta_Cliente.md`](forms/Formulario_Alta_Cliente.md) | Formulario de alta pregunta a pregunta, con bifurcación persona física / entidad y mapeo a columnas. |
| | [`rgpd/Aviso_RGPD_primera_capa.md`](rgpd/Aviso_RGPD_primera_capa.md) | Información por capas (art. 13 RGPD, art. 11 LOPDGDD). Versión v1-2026-12. |
| 2. Presupuesto y encargo | [`plantillas-word/`](plantillas-word/) | `Plantilla_Presupuesto.docx` y `Plantilla_Hoja_de_Encargo.docx` (con Anexo I de encargado del tratamiento, art. 28 RGPD), con controles de contenido para Power Automate. Campos en `CAMPOS.md`. |
| | [`herramientas/generar_plantillas_word.py`](herramientas/generar_plantillas_word.py) | Regenera las plantillas (`python generar_plantillas_word.py`, requiere python-docx). |
| 3. Guía fiscal | [`guias/Gastos_deducibles_autonomo.md`](guias/Gastos_deducibles_autonomo.md) | Gastos deducibles del autónomo en IRPF e IVA, con citas comprobadas en el BOE y lista de puntos pendientes de contrastar. |
| Despliegue | [`DESPLIEGUE.md`](DESPLIEGUE.md) | Licencias, orden de instalación, 6 flujos de Power Automate, documentación obligatoria y prueba completa. |

## Nombres internos que usan los flujos

No cambiar sin actualizar a la vez el script, el formulario y los flujos: `CodigoCliente`, `NIFCliente`, `TipoPersona`, `EstadoOnboarding`, `IdentidadVerificada`, `TitularRealVerificado`, `EsPRP`, `NivelRiesgo`, `AutorizacionDireccion`, `ProximaRevisionKYC`, `CaducidadDocId`, `ConsentComercial`, `FechaRetiradaConsent`, `FechaBaja`, `ConservarHasta`.

`CodigoShine` y `ConservarHasta` tienen el mismo nombre interno que en la biblioteca Expedientes a propósito.
