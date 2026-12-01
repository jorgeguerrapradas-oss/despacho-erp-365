"""Genera las plantillas Word del CRM con controles de contenido (content controls).

Salida (en ../plantillas-word/):
  - Plantilla_Presupuesto.docx
  - Plantilla_Hoja_de_Encargo.docx   (incluye el anexo de encargado del tratamiento, art. 28 RGPD)

Los controles son de los tipos que admite la acción "Rellenar una plantilla de Microsoft Word"
del conector Word Online (Business) de Power Automate: texto sin formato, lista desplegable y
sección repetible. La etiqueta (tag) y el título (alias) de cada control coinciden con el nombre
de la columna de la lista Clientes de SharePoint o con el campo calculado que indica
../plantillas-word/CAMPOS.md.

Uso:  python generar_plantillas_word.py
Requisito: python-docx (pip install python-docx)
"""

from pathlib import Path
import zipfile
import shutil

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.oxml import parse_xml
from docx.shared import Pt, Cm, RGBColor

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
W15_URI = 'http://schemas.microsoft.com/office/word/2012/wordml'
W15 = f'xmlns:w15="{W15_URI}"'
SALIDA = Path(__file__).resolve().parent.parent / 'plantillas-word'

_id = [1000]


def _nuevo_id():
    _id[0] += 1
    return _id[0]


def _esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def _run_xml(texto, gris=True, negrita=False):
    rpr = ''
    if gris or negrita:
        rpr = '<w:rPr>' + ('<w:b/>' if negrita else '') + ('<w:color w:val="7F7F7F"/>' if gris else '') + '</w:rPr>'
    return f'<w:r>{rpr}<w:t xml:space="preserve">{_esc(texto)}</w:t></w:r>'


def _sdt_pr(tag, tipo_xml):
    return (f'<w:sdtPr><w:alias w:val="{tag}"/><w:tag w:val="{tag}"/><w:id w:val="{_nuevo_id()}"/>'
            f'{tipo_xml}</w:sdtPr>')


# Datos fijos del despacho: no son controles, sino texto resaltado en amarillo que se edita UNA vez
# en Word al instalar las plantillas (así cada control aparece una sola vez y el flujo es más simple).
FIJOS = {'NombreDespacho', 'NIFDespacho', 'DomicilioDespacho', 'FirmanteDespacho', 'EmailPrivacidad',
         'UrlPrivacidad', 'AseguradoraRC', 'PolizaRC', 'LimiteRC'}


def cc(parrafo, tag, ejemplo=None):
    """Control de texto sin formato dentro de un párrafo (o texto fijo resaltado si tag está en FIJOS)."""
    ejemplo = ejemplo or f'[{tag}]'
    if tag in FIJOS:
        r = parrafo.add_run(ejemplo)
        r.font.highlight_color = WD_COLOR_INDEX.YELLOW
        return
    xml = f'<w:sdt {W}>{_sdt_pr(tag, "<w:text/>")}<w:sdtContent>{_run_xml(ejemplo)}</w:sdtContent></w:sdt>'
    parrafo._p.append(parse_xml(xml))


def cc_lista(parrafo, tag, opciones):
    """Lista desplegable. opciones = [(texto visible, valor)]. Muestra la primera."""
    items = ''.join(f'<w:listItem w:displayText="{_esc(d)}" w:value="{_esc(v)}"/>' for d, v in opciones)
    xml = (f'<w:sdt {W}>{_sdt_pr(tag, f"<w:dropDownList>{items}</w:dropDownList>")}'
           f'<w:sdtContent>{_run_xml(opciones[0][0])}</w:sdtContent></w:sdt>')
    parrafo._p.append(parse_xml(xml))


def texto(parrafo, t, negrita=False):
    r = parrafo.add_run(t)
    r.bold = negrita
    return r


def linea(doc, *partes, estilo=None, negrita_inicial=False):
    """Párrafo con mezcla de texto y controles. Las partes ('cc', tag) son controles."""
    p = doc.add_paragraph(style=estilo)
    for i, parte in enumerate(partes):
        if isinstance(parte, tuple) and parte[0] == 'cc':
            cc(p, *parte[1:])
        elif isinstance(parte, tuple) and parte[0] == 'lista':
            cc_lista(p, parte[1], parte[2])
        else:
            texto(p, parte, negrita=negrita_inicial and i == 0)
    return p


def tabla_repetible(doc, tag_seccion, columnas):
    """Tabla con cabecera y una fila dentro de una sección repetible (w15:repeatingSection).
    columnas = [(cabecera, tag_del_control, ancho_cm)]"""
    t = doc.add_table(rows=1, cols=len(columnas))
    t.style = 'Table Grid'
    for i, (cab, _, ancho) in enumerate(columnas):
        celda = t.rows[0].cells[i]
        celda.width = Cm(ancho)
        celda.paragraphs[0].add_run(cab).bold = True
    celdas = ''
    for cab, tag, ancho in columnas:
        tw = int(ancho * 567)
        jc = '<w:jc w:val="right"/>' if tag.startswith('Importe') else ''
        celdas += (f'<w:tc><w:tcPr><w:tcW w:w="{tw}" w:type="dxa"/></w:tcPr><w:p><w:pPr>{jc}</w:pPr>'
                   f'<w:sdt>{_sdt_pr(tag, "<w:text/>")}<w:sdtContent>{_run_xml(f"[{tag}]")}</w:sdtContent></w:sdt>'
                   f'</w:p></w:tc>')
    xml = (f'<w:sdt {W} {W15}><w:sdtPr><w:alias w:val="{tag_seccion}"/><w:tag w:val="{tag_seccion}"/>'
           f'<w:id w:val="{_nuevo_id()}"/><w15:repeatingSection/></w:sdtPr><w:sdtContent>'
           f'<w:sdt><w:sdtPr><w:id w:val="{_nuevo_id()}"/><w15:repeatingSectionItem/></w:sdtPr><w:sdtContent>'
           f'<w:tr>{celdas}</w:tr></w:sdtContent></w:sdt></w:sdtContent></w:sdt>')
    t._tbl.append(parse_xml(xml))
    return t


def base_documento(titulo):
    doc = Document()
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21.0)
    sec.left_margin = sec.right_margin = Cm(2.2)
    sec.top_margin = sec.bottom_margin = Cm(2.0)
    est = doc.styles['Normal']
    est.font.name = 'Calibri'
    est.font.size = Pt(10.5)
    est.paragraph_format.space_after = Pt(4)
    for nivel, tam in ((1, 15), (2, 12), (3, 11)):
        h = doc.styles[f'Heading {nivel}']
        h.font.name = 'Calibri'
        h.font.size = Pt(tam)
        h.font.color.rgb = RGBColor(0x1F, 0x3A, 0x5F)

    cab = sec.header.paragraphs[0]
    cc(cab, 'NombreDespacho', '[Nombre del despacho]')
    texto(cab, ' · NIF ')
    cc(cab, 'NIFDespacho', '[NIF]')
    texto(cab, ' · ')
    cc(cab, 'DomicilioDespacho', '[Domicilio]')
    cab.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    for r in cab.runs:
        r.font.size = Pt(8)

    h = doc.add_heading(titulo, level=1)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    return doc


def bloque_cliente(doc):
    doc.add_heading('Cliente', level=2)
    linea(doc, 'Nombre o razón social: ', ('cc', 'Title', '[Nombre o razón social]'))
    linea(doc, 'NIF/NIE/CIF: ', ('cc', 'NIFCliente'), '    Código de cliente: ', ('cc', 'CodigoCliente'))
    linea(doc, 'Domicilio: ', ('cc', 'Domicilio'), ', ', ('cc', 'CodigoPostal'), ' ', ('cc', 'Municipio'),
          ' (', ('cc', 'Provincia'), ')')
    linea(doc, 'Representado por: ', ('cc', 'Representante', '[Representante, si es entidad]'),
          ', NIF ', ('cc', 'NIFRepresentante'), ', en calidad de ', ('cc', 'CalidadRepresentante', '[cargo]'))
    linea(doc, 'Correo electrónico: ', ('cc', 'EmailCliente'), '    Teléfono: ', ('cc', 'TelefonoCliente'))


OPC_IVA = [('21 %', '21'), ('Exento (art. 20 LIVA)', '0')]
OPC_RET = [('15 %', '15'), ('7 % (inicio de actividad, art. 95.1 RIRPF)', '7'), ('No procede', '0')]
COLUMNAS_SERVICIOS = [('Servicio', 'Concepto', 8.0), ('Periodicidad', 'Periodicidad', 3.2),
                      ('Unidades', 'Unidades', 2.0), ('Importe (€, sin IVA)', 'ImporteLinea', 3.4)]


def bloque_honorarios(doc):
    tabla_repetible(doc, 'Servicios', COLUMNAS_SERVICIOS)
    doc.add_paragraph()
    linea(doc, 'Base imponible: ', ('cc', 'BaseImponible', '[0,00]'), ' €')
    linea(doc, 'IVA (', ('lista', 'TipoIVA', OPC_IVA), '): ', ('cc', 'CuotaIVA', '[0,00]'), ' €')
    linea(doc, 'Retención IRPF (', ('lista', 'TipoRetencion', OPC_RET), '): -', ('cc', 'ImporteRetencion', '[0,00]'), ' €')
    p = linea(doc, 'Total: ', ('cc', 'TotalPresupuesto', '[0,00]'), ' €')
    p.runs[0].bold = True


# ---------------------------------------------------------------------------------------
#  PRESUPUESTO
# ---------------------------------------------------------------------------------------

def presupuesto():
    doc = base_documento('Presupuesto de servicios profesionales')
    linea(doc, 'Presupuesto nº ', ('cc', 'NumPresupuesto', '[PRE-AAAA-NNNN]'), '    Fecha: ',
          ('cc', 'FechaPresupuesto', '[dd/mm/aaaa]'), '    Válido hasta: ', ('cc', 'ValidoHasta', '[dd/mm/aaaa]'))
    bloque_cliente(doc)

    doc.add_heading('Servicios y honorarios', level=2)
    linea(doc, ('cc', 'DescripcionEncargo', '[Descripción del encargo según la solicitud del cliente]'))
    bloque_honorarios(doc)

    doc.add_heading('Condiciones', level=2)
    for t in [
        'Forma de pago: ',
    ]:
        linea(doc, t, ('cc', 'FormaPago', '[domiciliación mensual / transferencia a 15 días]'))
    doc.add_paragraph(
        'Los honorarios no incluyen tasas, aranceles notariales o registrales, ni otros suplidos, que se '
        'repercutirán al cliente por su importe justificado. Los trabajos no incluidos en este presupuesto '
        'se presupuestarán aparte antes de realizarse.')
    doc.add_paragraph(
        'La retención de IRPF solo se aplica cuando el cliente está obligado a retener (empresarios, profesionales '
        'y entidades) y el despacho factura como profesional persona física; tipo general del 15 % y del 7 % en el '
        'año de inicio y los dos siguientes (art. 95.1 del Reglamento del IRPF, RD 439/2007). Tipo general de IVA: '
        '21 % (art. 90 de la Ley 37/1992).')
    doc.add_paragraph(
        'Este presupuesto no supone la aceptación del encargo. El encargo se formalizará mediante la hoja de '
        'encargo profesional, una vez completada la identificación del cliente que exige la Ley 10/2010, de '
        'prevención del blanqueo de capitales (arts. 3 a 5).')

    doc.add_heading('Aceptación', level=2)
    doc.add_paragraph('Conforme el cliente, en ________________, a ____ de ______________ de ______.')
    doc.add_paragraph('\n\nFdo.: ______________________________')

    p = doc.add_paragraph()
    texto(p, 'Protección de datos: ').bold = True
    texto(p, 'el responsable es ')
    cc(p, 'NombreDespacho', '[Nombre del despacho]')
    texto(p, '. Tratamos sus datos para preparar este presupuesto a petición suya (art. 6.1.b RGPD). '
             'Puede ejercer sus derechos en ')
    cc(p, 'EmailPrivacidad', '[correo de privacidad]')
    texto(p, '. Más información: ')
    cc(p, 'UrlPrivacidad', '[enlace a la información completa]')
    texto(p, '.')
    for r in p.runs:
        r.font.size = Pt(8)
    return doc


# ---------------------------------------------------------------------------------------
#  HOJA DE ENCARGO
# ---------------------------------------------------------------------------------------

def clausula(doc, titulo, *parrafos):
    doc.add_heading(titulo, level=3)
    for par in parrafos:
        if isinstance(par, list):
            linea(doc, *par)
        else:
            doc.add_paragraph(par)


def hoja_encargo():
    doc = base_documento('Hoja de encargo profesional')
    linea(doc, 'Encargo nº ', ('cc', 'NumEncargo', '[ENC-AAAA-NNNN]'), '    Presupuesto de referencia: ',
          ('cc', 'NumPresupuesto', '[PRE-AAAA-NNNN]'))
    linea(doc, 'En ', ('cc', 'LugarFirma', '[localidad]'), ', a ', ('cc', 'FechaEncargo', '[dd/mm/aaaa]'), '.')

    doc.add_heading('Reunidos', level=2)
    linea(doc, 'De una parte, ', ('cc', 'NombreDespacho', '[Nombre del despacho]'), ', con NIF ',
          ('cc', 'NIFDespacho', '[NIF]'), ' y domicilio en ', ('cc', 'DomicilioDespacho', '[Domicilio]'),
          ', representado por ', ('cc', 'FirmanteDespacho', '[nombre y cargo]'), ' (en adelante, «el Despacho»).')
    linea(doc, 'De otra parte, ', ('cc', 'Title', '[Nombre o razón social]'), ', con NIF ', ('cc', 'NIFCliente'),
          ' y domicilio en ', ('cc', 'Domicilio'), ', ', ('cc', 'CodigoPostal'), ' ', ('cc', 'Municipio'),
          ', representado, en su caso, por ', ('cc', 'Representante', '[representante]'), ', con NIF ',
          ('cc', 'NIFRepresentante'), ' (en adelante, «el Cliente»).')
    doc.add_paragraph('Ambas partes se reconocen capacidad para obligarse y acuerdan este encargo profesional '
                      'con arreglo a las siguientes cláusulas.')

    doc.add_heading('Cláusulas', level=2)
    clausula(doc, '1. Objeto',
             ['El Cliente encarga al Despacho la prestación de los siguientes servicios profesionales: ',
              ('cc', 'DescripcionEncargo', '[descripción del encargo]'), '.'],
             'El detalle de servicios y honorarios figura en la cláusula 4. Cualquier servicio distinto requerirá '
             'presupuesto y aceptación previos, por escrito o por correo electrónico.')
    clausula(doc, '2. Naturaleza del contrato',
             'Este contrato es un arrendamiento de servicios (art. 1544 del Código Civil) por el que el Despacho '
             'se obliga a prestar los servicios con la diligencia profesional exigible, sin garantizar un resultado '
             'concreto ante la Administración o los tribunales. En los trámites que el Despacho realice en nombre '
             'del Cliente ante terceros actuará como mandatario (arts. 1709 y siguientes del Código Civil), con la '
             'representación que el Cliente le otorgue para cada caso, y responderá conforme al art. 1726 del '
             'Código Civil.')
    clausula(doc, '3. Obligaciones de las partes',
             'El Despacho se obliga a: (a) prestar los servicios con diligencia y conforme a la normativa vigente; '
             '(b) guardar secreto sobre la información del Cliente; (c) informar al Cliente de los plazos, '
             'requerimientos y resultados relevantes; (d) conservar la documentación durante los plazos legales.',
             'El Cliente se obliga a: (a) facilitar en plazo la documentación e información completa y veraz que '
             'el Despacho le solicite; (b) comunicar cualquier cambio en sus datos, actividad, titularidad real o '
             'representación; (c) abonar los honorarios pactados. El Despacho no responderá de las consecuencias '
             'de la falta, inexactitud o entrega tardía de la información del Cliente.')
    doc.add_heading('4. Honorarios y forma de pago', level=3)
    bloque_honorarios(doc)
    linea(doc, 'Forma de pago: ', ('cc', 'FormaPago', '[domiciliación mensual / transferencia a 15 días]'), '.')
    doc.add_paragraph('Los honorarios se actualizarán cada 1 de enero conforme a la variación anual del IPC '
                      'general publicada por el INE, salvo pacto distinto. Los suplidos (tasas, aranceles, '
                      'gastos de terceros) se repercutirán por su importe justificado. Ante el impago de dos '
                      'mensualidades, el Despacho podrá suspender los servicios previo aviso escrito de 15 días, '
                      'informando al Cliente de los plazos pendientes.')
    clausula(doc, '5. Duración y terminación',
             ['El encargo comienza el ', ('cc', 'FechaInicio', '[dd/mm/aaaa]'), ' y tiene una duración ',
              ('lista', 'Duracion', [('anual, prorrogable tácitamente por años', 'anual'),
                                     ('limitada a la realización del encargo', 'puntual')]), '.'],
             'Cualquiera de las partes puede darlo por terminado comunicándolo a la otra con 30 días de '
             'antelación, sin perjuicio de los honorarios devengados por el trabajo ya realizado. El mandato para '
             'actuar ante terceros se extingue además por las causas del art. 1732 del Código Civil. Al terminar, '
             'el Despacho entregará al Cliente su documentación y, si lo pide, la de las declaraciones y trámites '
             'realizados.')
    clausula(doc, '6. Prevención del blanqueo de capitales',
             'El Despacho es sujeto obligado de la Ley 10/2010, de 28 de abril (art. 2.1.m). El Cliente se obliga '
             'a facilitar la información y documentación necesaria para su identificación, la de su titular real '
             'y la de su actividad (arts. 3, 4 y 5), y a mantenerla actualizada. Si no se pudiera completar la '
             'diligencia debida, el Despacho no podrá iniciar o deberá terminar la relación (art. 7.3 Ley 10/2010). '
             'La documentación se conservará 10 años (art. 25).')
    clausula(doc, '7. Protección de datos',
             'Cada parte tratará los datos personales de la otra (y de sus representantes y personas de contacto) '
             'como responsable, para gestionar este contrato (art. 6.1.b RGPD) y cumplir sus obligaciones legales '
             '(art. 6.1.c RGPD). El Cliente ha recibido la información del art. 13 RGPD en el formulario de alta.',
             'Cuando, para prestar los servicios, el Despacho trate datos personales de los que el Cliente sea '
             'responsable (por ejemplo, de sus trabajadores, clientes o proveedores), lo hará como encargado del '
             'tratamiento en los términos del Anexo I, que forma parte de este contrato (art. 28.3 RGPD).')
    clausula(doc, '8. Confidencialidad y secreto profesional',
             'El Despacho y su personal guardarán secreto sobre toda la información del Cliente, también después '
             'de terminar el encargo, salvo obligación legal de comunicarla (en particular, las comunicaciones '
             'previstas en la Ley 10/2010).')
    clausula(doc, '9. Responsabilidad',
             ['El Despacho tiene contratado un seguro de responsabilidad civil profesional con ',
              ('cc', 'AseguradoraRC', '[aseguradora]'), ', póliza nº ', ('cc', 'PolizaRC', '[nº]'),
              ', con un límite de ', ('cc', 'LimiteRC', '[importe]'), ' € por siniestro.'])
    clausula(doc, '10. Comunicaciones',
             'Las comunicaciones se harán a los correos electrónicos indicados por las partes, que se consideran '
             'medio válido para las notificaciones derivadas de este contrato.')
    clausula(doc, '11. Ley aplicable y jurisdicción',
             ['Este contrato se rige por la ley española. ',
              ('lista', 'ClausulaFuero', [
                  ('Las partes se someten a los juzgados y tribunales del domicilio del Cliente.', 'domicilio'),
                  ('Las partes se someten a los juzgados y tribunales de [localidad del Despacho].', 'despacho')])],
             'Nota interna (borrar antes de firmar): si el Cliente es consumidor o el contrato es de adhesión, '
             'no es válida la sumisión expresa a otro fuero (art. 54.2 LEC): elija «domicilio del Cliente».')

    doc.add_paragraph('Y en prueba de conformidad, firman por duplicado en el lugar y fecha indicados.')
    t = doc.add_table(rows=1, cols=2)
    t.rows[0].cells[0].text = 'El Despacho\n\nFdo.: ____________________'
    t.rows[0].cells[1].text = 'El Cliente\n\nFdo.: ____________________'

    anexo_encargado(doc)
    return doc


def anexo_encargado(doc):
    h = doc.add_heading('Anexo I. Contrato de encargado del tratamiento (art. 28 RGPD)', level=1)
    h.paragraph_format.page_break_before = True
    doc.add_paragraph('Responsable del tratamiento: el Cliente. Encargado del tratamiento: el Despacho.')

    clausula(doc, '1. Objeto, duración, naturaleza y finalidad (art. 28.3 RGPD)',
             'El Despacho tratará por cuenta del Cliente los datos personales necesarios para prestar los '
             'servicios de la cláusula 1 del contrato, durante su vigencia. Tratamientos: recogida, registro, '
             'conservación, consulta, elaboración (también con herramientas de inteligencia artificial, en los '
             'términos del apartado 5), comunicación a las administraciones por cuenta del Cliente y supresión.')
    linea(doc, 'Servicios que implican tratamiento por cuenta del Cliente: ',
          ('cc', 'TratamientosEncargo', '[p. ej. nóminas y seguros sociales; contabilidad; modelos tributarios]'), '.')
    linea(doc, 'Categorías de interesados: ',
          ('cc', 'CategoriasInteresados', '[trabajadores; clientes; proveedores; socios]'), '.')
    linea(doc, 'Tipos de datos: ',
          ('cc', 'TiposDatos', '[identificativos; de contacto; económicos y bancarios; laborales; de afiliación a la '
                               'Seguridad Social]'), '.')
    linea(doc, '¿Incluye categorías especiales (art. 9 RGPD)? ',
          ('lista', 'CategoriasEspeciales', [
              ('Sí: datos de salud de bajas y reducciones de jornada, y afiliación sindical por cuotas descontadas en nómina', 'si'),
              ('No', 'no')]), '.')

    clausula(doc, '2. Obligaciones del encargado',
             'El Despacho se obliga a:',
             'a) Tratar los datos únicamente siguiendo instrucciones documentadas del Cliente, incluidas las '
             'transferencias internacionales, salvo obligación legal, en cuyo caso se lo informará antes del '
             'tratamiento (art. 28.3.a RGPD). Este contrato y los encargos concretos constituyen esas instrucciones.',
             'b) Garantizar que las personas autorizadas para tratar los datos se han comprometido a respetar la '
             'confidencialidad o están sujetas a una obligación legal de confidencialidad (art. 28.3.b).',
             'c) Aplicar las medidas de seguridad del art. 32 RGPD, como mínimo las del apartado 4 de este anexo '
             '(art. 28.3.c).',
             'd) Respetar las condiciones del apartado 3 para recurrir a otros encargados (art. 28.3.d).',
             'e) Asistir al Cliente para responder a las solicitudes de ejercicio de derechos de los interesados. Si '
             'un interesado se dirige al Despacho, se lo trasladará al Cliente en un plazo máximo de 5 días hábiles '
             '(art. 28.3.e).',
             'f) Ayudar al Cliente a cumplir los arts. 32 a 36 RGPD. En particular, notificará al Cliente sin '
             'dilación indebida, y en todo caso en un máximo de 48 horas, las violaciones de seguridad de los datos '
             'de las que tenga conocimiento (art. 33.2 RGPD) (art. 28.3.f).',
             'g) Al terminar el contrato, a elección del Cliente, devolverle o suprimir los datos y las copias, '
             'salvo que deban conservarse por obligación legal; en ese caso los mantendrá bloqueados mientras dure '
             'la obligación (art. 28.3.g RGPD y art. 32 LOPDGDD).',
             'h) Poner a disposición del Cliente la información necesaria para demostrar el cumplimiento de este '
             'anexo y permitir auditorías, con preaviso razonable. Informará inmediatamente al Cliente si considera '
             'que una instrucción infringe la normativa de protección de datos (art. 28.3.h).')

    clausula(doc, '3. Subencargados (art. 28.2 y 28.4 RGPD)',
             'El Cliente autoriza de forma general al Despacho a recurrir a los siguientes subencargados para '
             'prestar los servicios:')
    t = doc.add_table(rows=1, cols=3)
    t.style = 'Table Grid'
    for i, cab in enumerate(('Subencargado', 'Servicio', 'Ubicación de los datos / garantías')):
        t.rows[0].cells[i].paragraphs[0].add_run(cab).bold = True
    for fila in (('Microsoft Ireland Operations Ltd.', 'Microsoft 365 (correo, SharePoint, OneDrive, Forms)',
                  'UE (EU Data Boundary); accesos desde EE. UU. bajo Decisión (UE) 2023/1795 y cláusulas tipo'),
                 ('Microsoft Ireland Operations Ltd.', 'Microsoft 365 Copilot y Copilot Chat (IA generativa con los '
                  'modelos que Microsoft ofrezca en el servicio)',
                  'UE (EU Data Boundary) para los modelos de Microsoft; los de Anthropic integrados en Copilot, '
                  'según el apartado 5.e'),
                 ('Anthropic [entidad contratante según sus condiciones comerciales]', 'Claude (asistente de IA '
                  'generativa en plan profesional o de empresa, y modelos Claude dentro de Microsoft 365 Copilot)',
                  'Puede tratar datos fuera de la UE (EE. UU.); cláusulas contractuales tipo (art. 46.2.c RGPD) '
                  'incluidas en su contrato de encargado'),
                 ('[Entidad titular de Shine]', 'Shine (programa de gestión: contabilidad, nóminas, impuestos)', '[ ]'),
                 ('[Otros]', '[ ]', '[ ]')):
        c = t.add_row().cells
        for i, v in enumerate(fila):
            c[i].text = v
    doc.add_paragraph('El Despacho informará al Cliente de cualquier alta o sustitución de subencargados con al '
                      'menos 15 días de antelación, para que pueda oponerse. El Despacho impondrá a cada '
                      'subencargado las mismas obligaciones de este anexo y seguirá siendo plenamente responsable '
                      'ante el Cliente de su cumplimiento.')

    clausula(doc, '4. Medidas de seguridad (art. 32 RGPD)',
             '• Acceso a Microsoft 365 con autenticación multifactor y cuentas personales; permisos por área y '
             'expediente según la necesidad de conocer.',
             '• Cifrado de los datos en tránsito y en reposo (servicios de Microsoft 365) y cifrado de los equipos '
             'portátiles.',
             '• Historial de versiones y papelera de reciclaje en SharePoint; copia de seguridad periódica.',
             '• Envío de documentación con datos sensibles por enlace seguro, no por correo sin cifrar.',
             '• Formación anual del personal y compromiso escrito de confidencialidad.',
             '• Registro de las violaciones de seguridad y procedimiento de notificación.')

    clausula(doc, '5. Uso de herramientas de inteligencia artificial',
             'El Despacho utiliza sistemas de inteligencia artificial generativa: Microsoft 365 Copilot y Claude, '
             'de Anthropic (directamente y a través de Microsoft 365), para tareas de apoyo: resumir y clasificar documentación, extraer datos de '
             'facturas, nóminas y notificaciones, y preparar borradores de escritos, informes y correos. Para estas '
             'tareas el Despacho actúa como responsable del despliegue de esos sistemas (art. 3.4 del Reglamento '
             '(UE) 2024/1689, de Inteligencia Artificial) y, respecto de los datos del Cliente, como encargado del '
             'tratamiento, por lo que solo los usa dentro de las instrucciones de este anexo (art. 28.3.a RGPD).')
    linea(doc, 'Instrucción del Cliente: ',
          ('lista', 'AutorizaIA', [
              ('El Cliente autoriza el uso de inteligencia artificial en los términos de este apartado.', 'si'),
              ('El Cliente autoriza el uso de inteligencia artificial solo con datos previamente anonimizados o '
               'seudonimizados.', 'anonimizados'),
              ('El Cliente no autoriza el uso de inteligencia artificial con sus datos.', 'no')]))
    doc.add_paragraph('Cuando el uso esté autorizado, el Despacho se obliga a:')
    for t in (
        'a) Revisión humana: todo resultado generado por IA será revisado por un profesional del Despacho antes de '
        'usarse, presentarse ante una administración o enviarse al Cliente. La IA no tomará decisiones que '
        'produzcan efectos jurídicos sobre los interesados o les afecten significativamente (art. 22 RGPD).',
        'b) Usos excluidos: no se usará la IA para seleccionar, evaluar, promocionar o despedir a trabajadores '
        'del Cliente ni para asignarles tareas en función de su comportamiento o rasgos personales, usos que el '
        'Reglamento de IA califica como de alto riesgo (art. 6.2 y anexo III, punto 4). Tampoco con categorías '
        'especiales de datos (art. 9 RGPD), como partes de baja o informes médicos, salvo autorización expresa '
        'y escrita del Cliente.',
        'c) Sin entrenamiento: los datos del Cliente no se usarán para entrenar ni mejorar modelos de IA. Solo se '
        'usarán servicios cuyas condiciones contractuales lo garanticen y que traten los datos como encargado '
        'del Despacho.',
        'd) Mismo entorno y permisos: la IA solo accede a la información a la que ya tiene acceso el profesional que '
        'la usa en Microsoft 365, con los mismos permisos por área y expediente. No se copiarán datos del Cliente '
        'en herramientas de IA de uso personal o gratuitas ni en cuentas no corporativas.',
        'e) Ubicación de los datos y transferencias: los modelos de Microsoft tratan los datos dentro de la Unión '
        'Europea (EU Data Boundary). Claude, de Anthropic, puede tratarlos en Estados Unidos; esa transferencia '
        'se ampara en las cláusulas contractuales tipo de la Comisión Europea incluidas en el contrato de '
        'encargado de Anthropic (art. 46.2.c RGPD). Si el Cliente ha elegido «solo con datos anonimizados o '
        'seudonimizados», a Claude solo se le facilitarán datos en esa forma. Cualquier otro proveedor de IA se '
        'añadirá conforme al apartado 3.',
        'f) Registro y formación: el Despacho mantendrá un registro de las herramientas de IA autorizadas y de sus '
        'usos, formará a su personal en su uso responsable y valorará la necesidad de una evaluación de impacto '
        '(art. 35 RGPD) antes de cada nuevo uso que pueda entrañar un alto riesgo.',
    ):
        doc.add_paragraph(t)

    clausula(doc, '6. Obligaciones del Cliente',
             'El Cliente garantiza que los datos que entrega al Despacho se han obtenido lícitamente y que ha '
             'informado a los interesados (arts. 13 y 14 RGPD). Supervisará el tratamiento y entregará las '
             'instrucciones por escrito.')
    clausula(doc, '7. Responsabilidad',
             'Si el Despacho determina por su cuenta los fines y medios de un tratamiento, será considerado '
             'responsable de ese tratamiento (art. 28.10 RGPD).')
    doc.add_paragraph('Firmado junto con el contrato principal.')


# ---------------------------------------------------------------------------------------

def _declarar_w15(ruta):
    """Declara el espacio de nombres w15 en la raíz de document.xml y lo añade a mc:Ignorable.
    Word 2013+ lo entiende igualmente, pero así el archivo es más limpio para otras herramientas."""
    tmp = ruta.with_suffix('.tmp')
    with zipfile.ZipFile(ruta) as zin, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == 'word/document.xml':
                xml = data.decode('utf-8')
                cabecera, resto = xml.split('<w:document', 1)
                apertura, cuerpo = resto.split('>', 1)
                if 'xmlns:w15=' not in apertura:
                    apertura += f' {W15}'
                if 'mc:Ignorable="' in apertura and 'w15' not in apertura.split('mc:Ignorable="')[1].split('"')[0]:
                    apertura = apertura.replace('mc:Ignorable="', 'mc:Ignorable="w15 ', 1)
                data = (cabecera + '<w:document' + apertura + '>' + cuerpo).encode('utf-8')
            zout.writestr(item, data)
    shutil.move(tmp, ruta)


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    for nombre, fabrica in (('Plantilla_Presupuesto.docx', presupuesto),
                            ('Plantilla_Hoja_de_Encargo.docx', hoja_encargo)):
        ruta = SALIDA / nombre
        fabrica().save(ruta)
        _declarar_w15(ruta)
        print(f'Generado {ruta}')


if __name__ == '__main__':
    main()
