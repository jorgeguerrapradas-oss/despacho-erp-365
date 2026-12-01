<#
.SYNOPSIS
    Crea en SharePoint Online la lista "Clientes" del CRM del despacho, con los campos de
    diligencia debida (KYC, Ley 10/2010) y de información y consentimiento (RGPD/LOPDGDD/LSSI).

.DESCRIPTION
    Mismo diseño que sharepoint-script/Crear-ListasExpedientes.ps1:
    - IDEMPOTENTE: si la lista, una columna o una vista ya existen, las salta.
    - Columnas A NIVEL DE LISTA (desaparecen al revertir con Revertir-ListaClientes.ps1).
    - No borra ni modifica datos existentes.
    - Admite -WhatIf.
    - Opcional -RestringirPermisos: rompe la herencia de permisos de la lista y deja acceso
      solo a los propietarios del sitio y al grupo que se indique (ver INSTRUCCIONES).

    La lista se rellena desde el formulario de alta de Microsoft Forms mediante el flujo
    "Alta de cliente" de Power Automate (ver ../DESPLIEGUE.md). Los nombres internos de esta
    tabla son los que usa el flujo: NO cambiarlos sin actualizar a la vez el flujo y
    ../forms/Formulario_Alta_Cliente.md.

    Base legal de los campos (comprobada en el BOE consolidado y EUR-Lex el 01/12/2026):
      Ley 10/2010, de 28 de abril, de prevención del blanqueo de capitales (BOE-A-2010-6737):
        art. 2.1.m  los asesores fiscales y contables externos son sujetos obligados.
        art. 3      identificación formal con documento fehaciente ANTES de la relación.
        art. 4      identificación del titular real (>25 % o control; si no lo hay, el administrador).
        art. 5      propósito e índole de la relación y actividad del cliente.
        art. 14     personas con responsabilidad pública (PRP): autorización directiva, origen de fondos.
        art. 25     conservación de la documentación durante 10 años.
      Reglamento (UE) 2016/679 (RGPD): art. 13 (información al recoger los datos),
        art. 6.1 (bases jurídicas), art. 7.1 (poder demostrar el consentimiento).
      LO 3/2018 (LOPDGDD): art. 11 (información por capas).
      Ley 34/2002 (LSSI-CE): art. 21 (comunicaciones comerciales por correo electrónico).

.PARAMETER SiteUrl
    URL del sitio de SharePoint, p. ej. https://midespacho.sharepoint.com/sites/Clientes

.PARAMETER ClientId
    Id. de aplicación (cliente) de la app de Entra ID para PnP PowerShell
    (ver sharepoint-script/INSTRUCCIONES.md, paso 3).

.PARAMETER RestringirPermisos
    Rompe la herencia de permisos de la lista. Solo conserva a los propietarios del sitio.

.PARAMETER GrupoAcceso
    Con -RestringirPermisos: grupo de Microsoft 365 o de seguridad (correo) al que se da
    permiso de edición, p. ej. equipo-clientes@midespacho.es

.EXAMPLE
    .\Crear-ListaClientes.ps1 -SiteUrl https://midespacho.sharepoint.com/sites/Clientes -ClientId 00000000-0000-0000-0000-000000000000 -WhatIf

.NOTES
    Requisitos: PowerShell 7.4 o superior y módulo PnP.PowerShell 3.x.
    Permisos: propietario del sitio (o administrador de SharePoint).
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)][string]$SiteUrl,
    [Parameter(Mandatory = $true)][string]$ClientId,
    [switch]$RestringirPermisos,
    [string]$GrupoAcceso
)

$ErrorActionPreference = 'Stop'

# =====================================================================================
#  CONFIGURACIÓN
# =====================================================================================

$NombreLista = 'Clientes'
$UrlLista    = 'Lists/Clientes'

# Mismas áreas que la biblioteca Expedientes (Crear-ListasExpedientes.ps1)
$Areas = @('Laboral', 'Fiscal', 'Contable', 'Civil', 'Mercantil', 'Herencias y sucesiones', 'Administrativo', 'Otros')

# Tipos admitidos: Texto, TextoLargo, Eleccion, EleccionMultiple, Fecha, Numero, Moneda, SiNo, Persona
# La columna Título (Title) se renombra a "Nombre o razón social".
$ColumnasClientes = @(
    # --- Identificación y contacto --------------------------------------------------
    @{ Interno = 'CodigoCliente';      Nombre = 'Código cliente';         Tipo = 'Texto'; Indexada = $true
       Descripcion = 'Código interno CLI-AAAA-NNNN. Lo asigna el flujo de alta.' }
    @{ Interno = 'CodigoCEGID';        Nombre = 'Código cliente CEGID';   Tipo = 'Texto'; Indexada = $true
       Descripcion = 'Código del cliente en CEGID Despachos, para enlazar con el ERP' }
    @{ Interno = 'TipoPersona';        Nombre = 'Tipo de persona';        Tipo = 'Eleccion'; Requerida = $true; Indexada = $true
       Opciones = @('Persona física', 'Persona jurídica', 'Entidad sin personalidad jurídica') }
    @{ Interno = 'NIFCliente';         Nombre = 'NIF/NIE/CIF';            Tipo = 'Texto'; Requerida = $true; Indexada = $true }
    @{ Interno = 'TipoDocIdentidad';   Nombre = 'Documento de identidad'; Tipo = 'Eleccion'
       Opciones = @('DNI', 'NIE / TIE', 'Pasaporte', 'NIF de entidad', 'Otro documento oficial')
       Descripcion = 'Documento fehaciente con el que se comprueba la identidad (art. 3.2 Ley 10/2010)' }
    @{ Interno = 'CaducidadDocId';     Nombre = 'Caducidad del documento'; Tipo = 'Fecha'
       Descripcion = 'Para pedir la renovación antes de que caduque' }
    @{ Interno = 'EmailCliente';       Nombre = 'Correo electrónico';     Tipo = 'Texto'; Indexada = $true }
    @{ Interno = 'TelefonoCliente';    Nombre = 'Teléfono';               Tipo = 'Texto' }
    @{ Interno = 'Domicilio';          Nombre = 'Domicilio';              Tipo = 'Texto' }
    @{ Interno = 'CodigoPostal';       Nombre = 'Código postal';          Tipo = 'Texto' }
    @{ Interno = 'Municipio';          Nombre = 'Municipio';              Tipo = 'Texto' }
    @{ Interno = 'Provincia';          Nombre = 'Provincia';              Tipo = 'Texto' }
    @{ Interno = 'Pais';               Nombre = 'País';                   Tipo = 'Texto'; Defecto = 'España' }
    @{ Interno = 'Representante';      Nombre = 'Representante / administrador'; Tipo = 'Texto'
       Descripcion = 'Persona física que actúa en nombre del cliente' }
    @{ Interno = 'NIFRepresentante';   Nombre = 'NIF del representante';  Tipo = 'Texto' }
    @{ Interno = 'PoderVerificado';    Nombre = 'Poder de representación verificado'; Tipo = 'SiNo'; Defecto = '0' }

    # --- Diligencia debida (KYC) - Ley 10/2010 ----------------------------------------
    @{ Interno = 'IdentidadVerificada'; Nombre = 'Identidad verificada';  Tipo = 'SiNo'; Defecto = '0'
       Descripcion = 'Comprobada con documento fehaciente antes de iniciar la relación (art. 3 Ley 10/2010)' }
    @{ Interno = 'ActividadCliente';   Nombre = 'Actividad profesional o empresarial'; Tipo = 'Texto'
       Descripcion = 'Naturaleza de la actividad del cliente (art. 5 Ley 10/2010)' }
    @{ Interno = 'EpigrafeIAE';        Nombre = 'Epígrafe IAE / CNAE';    Tipo = 'Texto' }
    @{ Interno = 'PropositoRelacion';  Nombre = 'Propósito de la relación'; Tipo = 'TextoLargo'
       Descripcion = 'Propósito e índole prevista de la relación de negocios (art. 5 Ley 10/2010)' }
    @{ Interno = 'ServiciosSolicitados'; Nombre = 'Servicios solicitados'; Tipo = 'EleccionMultiple'; Opciones = $Areas }
    @{ Interno = 'TitularReal';        Nombre = 'Titular(es) real(es)';   Tipo = 'TextoLargo'
       Descripcion = 'Nombre, NIF y % de cada persona física con más del 25 % o control; si no la hay, los administradores (art. 4.2.b y b bis Ley 10/2010)' }
    @{ Interno = 'TitularRealVerificado'; Nombre = 'Titular real verificado'; Tipo = 'SiNo'; Defecto = '0'
       Descripcion = 'Art. 4.1 Ley 10/2010. Sin estructura de propiedad determinada no se puede iniciar la relación (art. 4.4).' }
    @{ Interno = 'EsPRP';              Nombre = 'Persona con responsabilidad pública'; Tipo = 'Eleccion'; Defecto = 'No'; Indexada = $true
       Opciones = @('No', 'Sí, el cliente o titular real', 'Sí, familiar o allegado')
       Descripcion = 'Art. 14 Ley 10/2010 (incluye a quien dejó el cargo hace menos de 2 años, art. 14.9)' }
    @{ Interno = 'OrigenFondos';       Nombre = 'Origen del patrimonio y de los fondos'; Tipo = 'TextoLargo'
       Descripcion = 'Obligatorio si es PRP o riesgo alto (art. 14.5.c Ley 10/2010)' }
    @{ Interno = 'NivelRiesgo';        Nombre = 'Nivel de riesgo';        Tipo = 'Eleccion'; Defecto = 'Pendiente de evaluar'; Indexada = $true
       Opciones = @('Pendiente de evaluar', 'Bajo', 'Medio', 'Alto')
       Descripcion = 'Según la política de admisión de clientes del despacho' }
    @{ Interno = 'AutorizacionDireccion'; Nombre = 'Autorizado por la dirección'; Tipo = 'SiNo'; Defecto = '0'
       Descripcion = 'Necesario para PRP (art. 14.5.b Ley 10/2010) y para riesgo alto' }
    @{ Interno = 'FechaDiligencia';    Nombre = 'Fecha de la diligencia debida'; Tipo = 'Fecha' }
    @{ Interno = 'ProximaRevisionKYC'; Nombre = 'Próxima revisión KYC';  Tipo = 'Fecha'; Indexada = $true
       Descripcion = 'Seguimiento de la relación de negocios. Sugerido: riesgo alto 1 año, medio 2, bajo 5.' }

    # --- RGPD / LOPDGDD / LSSI ------------------------------------------------------
    @{ Interno = 'InfoRGPDEntregada';  Nombre = 'Información RGPD entregada'; Tipo = 'SiNo'; Defecto = '0'
       Descripcion = 'Art. 13 RGPD y art. 11 LOPDGDD (primera capa en el formulario, segunda capa en la web)' }
    @{ Interno = 'FechaInfoRGPD';      Nombre = 'Fecha de la información RGPD'; Tipo = 'Fecha' }
    @{ Interno = 'VersionAvisoRGPD';   Nombre = 'Versión del aviso RGPD'; Tipo = 'Texto'
       Descripcion = 'P. ej. v1-2026-12. Permite demostrar qué texto se entregó (art. 5.2 RGPD)' }
    @{ Interno = 'ConsentComercial';   Nombre = 'Acepta comunicaciones comerciales'; Tipo = 'SiNo'; Defecto = '0'; Indexada = $true
       Descripcion = 'Consentimiento separado y no premarcado (art. 6.1.a y 7 RGPD; art. 21 LSSI)' }
    @{ Interno = 'FechaConsentimiento'; Nombre = 'Fecha del consentimiento'; Tipo = 'Fecha' }
    @{ Interno = 'CanalConsentimiento'; Nombre = 'Canal del consentimiento'; Tipo = 'Eleccion'
       Opciones = @('Formulario web (Forms)', 'Papel firmado', 'Correo electrónico', 'Presencial con registro') }
    @{ Interno = 'FechaRetiradaConsent'; Nombre = 'Fecha de retirada del consentimiento'; Tipo = 'Fecha'
       Descripcion = 'Si se rellena, el flujo pone "Acepta comunicaciones comerciales" en No (art. 7.3 RGPD)' }

    # --- Ciclo de vida ----------------------------------------------------------------
    @{ Interno = 'EstadoOnboarding';   Nombre = 'Estado';                 Tipo = 'Eleccion'; Defecto = 'Solicitud recibida'; Indexada = $true
       Opciones = @('Solicitud recibida', 'Pendiente de documentación', 'KYC verificado', 'Presupuesto enviado',
                    'Encargo firmado', 'Cliente activo', 'Rechazado', 'Baja') }
    @{ Interno = 'ResponsableCliente'; Nombre = 'Responsable';            Tipo = 'Persona'; Indexada = $true }
    @{ Interno = 'FechaAlta';          Nombre = 'Fecha de alta';          Tipo = 'Fecha' }
    @{ Interno = 'FechaBaja';          Nombre = 'Fecha de fin de la relación'; Tipo = 'Fecha'
       Descripcion = 'Desde esta fecha cuentan los 10 años de conservación (art. 25.1 Ley 10/2010)' }
    @{ Interno = 'ConservarHasta';     Nombre = 'Conservar hasta';        Tipo = 'Fecha'; Indexada = $true
       Descripcion = 'Fecha de baja + 10 años (art. 25 Ley 10/2010). Después, supresión (art. 5.1.e RGPD).' }
    @{ Interno = 'CarpetaCliente';     Nombre = 'Carpeta de documentación'; Tipo = 'Texto'
       Descripcion = 'Enlace a la carpeta del cliente en la biblioteca Expedientes (DNI, escrituras, encargo)' }
    @{ Interno = 'ObservacionesCli';   Nombre = 'Observaciones';          Tipo = 'TextoLargo' }
)

# --- Vistas --------------------------------------------------------------------------
$EnAlta = "<And><Neq><FieldRef Name='EstadoOnboarding'/><Value Type='Choice'>Cliente activo</Value></Neq>" +
          "<And><Neq><FieldRef Name='EstadoOnboarding'/><Value Type='Choice'>Rechazado</Value></Neq>" +
          "<Neq><FieldRef Name='EstadoOnboarding'/><Value Type='Choice'>Baja</Value></Neq></And></And>"

$VistasClientes = @(
    @{ Titulo = 'Altas en curso'; Defecto = $true
       Campos = @('LinkTitle', 'CodigoCliente', 'NIFCliente', 'TipoPersona', 'EstadoOnboarding', 'IdentidadVerificada', 'TitularRealVerificado', 'NivelRiesgo', 'ResponsableCliente', 'Created')
       Query  = "<Where>$EnAlta</Where><OrderBy><FieldRef Name='Created' Ascending='FALSE'/></OrderBy>" }
    @{ Titulo = 'Clientes activos'
       Campos = @('LinkTitle', 'CodigoCliente', 'CodigoCEGID', 'NIFCliente', 'ServiciosSolicitados', 'NivelRiesgo', 'ResponsableCliente')
       Query  = "<Where><Eq><FieldRef Name='EstadoOnboarding'/><Value Type='Choice'>Cliente activo</Value></Eq></Where><OrderBy><FieldRef Name='Title'/></OrderBy>" }
    @{ Titulo = 'Revisión KYC próxima (30 días)'
       Campos = @('LinkTitle', 'CodigoCliente', 'NivelRiesgo', 'EsPRP', 'FechaDiligencia', 'ProximaRevisionKYC', 'CaducidadDocId', 'ResponsableCliente')
       Query  = "<Where><Leq><FieldRef Name='ProximaRevisionKYC'/><Value Type='DateTime'><Today OffsetDays='30'/></Value></Leq></Where><OrderBy><FieldRef Name='ProximaRevisionKYC'/></OrderBy>" }
    @{ Titulo = 'PRP y riesgo alto'
       Campos = @('LinkTitle', 'CodigoCliente', 'EsPRP', 'NivelRiesgo', 'AutorizacionDireccion', 'OrigenFondos', 'ResponsableCliente')
       Query  = "<Where><Or><Neq><FieldRef Name='EsPRP'/><Value Type='Choice'>No</Value></Neq><Eq><FieldRef Name='NivelRiesgo'/><Value Type='Choice'>Alto</Value></Eq></Or></Where>" }
    @{ Titulo = 'Con consentimiento comercial'
       Campos = @('LinkTitle', 'EmailCliente', 'FechaConsentimiento', 'CanalConsentimiento')
       Query  = "<Where><Eq><FieldRef Name='ConsentComercial'/><Value Type='Boolean'>1</Value></Eq></Where><OrderBy><FieldRef Name='Title'/></OrderBy>" }
    @{ Titulo = 'Pendientes de supresión'
       Campos = @('LinkTitle', 'CodigoCliente', 'EstadoOnboarding', 'FechaBaja', 'ConservarHasta')
       Query  = "<Where><Leq><FieldRef Name='ConservarHasta'/><Value Type='DateTime'><Today/></Value></Leq></Where><OrderBy><FieldRef Name='ConservarHasta'/></OrderBy>" }
    @{ Titulo = 'Todos los clientes'
       Campos = @('LinkTitle', 'CodigoCliente', 'NIFCliente', 'TipoPersona', 'EstadoOnboarding', 'NivelRiesgo', 'ResponsableCliente', 'Modified')
       Query  = "<OrderBy><FieldRef Name='Title'/></OrderBy>" }
)

# =====================================================================================
#  FUNCIONES (iguales que en Crear-ListasExpedientes.ps1)
# =====================================================================================

function ConvertTo-XmlSeguro([string]$Texto) {
    return [System.Security.SecurityElement]::Escape($Texto)
}

function New-CampoXml([hashtable]$C) {
    $interno = $C.Interno
    $nombre  = ConvertTo-XmlSeguro $C.Nombre
    $req     = if ($C.Requerida) { 'TRUE' } else { 'FALSE' }
    $desc    = if ($C.Descripcion) { " Description=`"$(ConvertTo-XmlSeguro $C.Descripcion)`"" } else { '' }
    $comunes = "ID=`"{$([guid]::NewGuid())}`" Name=`"$interno`" StaticName=`"$interno`" DisplayName=`"$nombre`" Required=`"$req`"$desc"
    $defecto = if ($null -ne $C.Defecto) { "<Default>$(ConvertTo-XmlSeguro $C.Defecto)</Default>" } else { '' }

    switch ($C.Tipo) {
        'Texto'      { return "<Field Type=`"Text`" $comunes MaxLength=`"255`">$defecto</Field>" }
        'TextoLargo' { return "<Field Type=`"Note`" $comunes NumLines=`"6`" RichText=`"FALSE`" />" }
        'Numero'     { return "<Field Type=`"Number`" $comunes>$defecto</Field>" }
        'Moneda'     { return "<Field Type=`"Currency`" $comunes LCID=`"3082`" Decimals=`"2`">$defecto</Field>" }
        'Fecha'      { return "<Field Type=`"DateTime`" $comunes Format=`"DateOnly`" FriendlyDisplayFormat=`"Disabled`">$defecto</Field>" }
        'SiNo'       { return "<Field Type=`"Boolean`" $comunes>$defecto</Field>" }
        'Persona'    { return "<Field Type=`"User`" $comunes UserSelectionMode=`"PeopleOnly`" UserSelectionScope=`"0`" ShowField=`"ImnName`" />" }
        { $_ -in 'Eleccion', 'EleccionMultiple' } {
            $tipoSp  = if ($C.Tipo -eq 'EleccionMultiple') { 'MultiChoice' } else { 'Choice' }
            $formato = if ($C.Tipo -eq 'EleccionMultiple') { '' } else { ' Format="Dropdown"' }
            $choices = ($C.Opciones | ForEach-Object { "<CHOICE>$(ConvertTo-XmlSeguro $_)</CHOICE>" }) -join ''
            return "<Field Type=`"$tipoSp`" $comunes$formato FillInChoice=`"FALSE`">$defecto<CHOICES>$choices</CHOICES></Field>"
        }
        default { throw "Tipo de columna desconocido: '$($C.Tipo)' en '$interno'" }
    }
}

function Add-Columnas {
    [CmdletBinding(SupportsShouldProcess = $true)]
    param([string]$Lista, [array]$Columnas)
    $existentes = Get-PnPField -List $Lista | Select-Object -ExpandProperty InternalName
    foreach ($c in $Columnas) {
        if ($existentes -contains $c.Interno) {
            Write-Host "   = Columna '$($c.Nombre)' ($($c.Interno)) ya existe; se omite." -ForegroundColor DarkGray
            continue
        }
        if ($PSCmdlet.ShouldProcess("$Lista", "Crear columna '$($c.Nombre)' [$($c.Tipo)]")) {
            $null = Add-PnPFieldFromXml -List $Lista -FieldXml (New-CampoXml $c)
            if ($c.Indexada) {
                $null = Set-PnPField -List $Lista -Identity $c.Interno -Values @{ Indexed = $true }
            }
            Write-Host "   + Columna '$($c.Nombre)' creada." -ForegroundColor Green
        }
    }
}

function Add-Vistas {
    [CmdletBinding(SupportsShouldProcess = $true)]
    param([string]$Lista, [array]$Vistas)
    $existentes = Get-PnPView -List $Lista | Select-Object -ExpandProperty Title
    foreach ($v in $Vistas) {
        if ($existentes -contains $v.Titulo) {
            Write-Host "   = Vista '$($v.Titulo)' ya existe; se omite." -ForegroundColor DarkGray
            continue
        }
        if ($PSCmdlet.ShouldProcess("$Lista", "Crear vista '$($v.Titulo)'")) {
            $p = @{ List = $Lista; Title = $v.Titulo; Fields = $v.Campos; Query = $v.Query; RowLimit = 100; Paged = $true }
            if ($v.Defecto) { $p.SetAsDefault = $true }
            $null = Add-PnPView @p
            Write-Host "   + Vista '$($v.Titulo)' creada." -ForegroundColor Green
        }
    }
}

# =====================================================================================
#  EJECUCIÓN
# =====================================================================================

$log = Join-Path $PSScriptRoot ("Crear-ListaClientes_{0:yyyyMMdd_HHmmss}.log" -f (Get-Date))
Start-Transcript -Path $log -WhatIf:$false | Out-Null

try {
    Write-Host "Conectando a $SiteUrl ..." -ForegroundColor Cyan
    Connect-PnPOnline -Url $SiteUrl -ClientId $ClientId -Interactive

    Write-Host "`nLista '$NombreLista'" -ForegroundColor Cyan
    if (Get-PnPList -Identity $NombreLista -ErrorAction SilentlyContinue) {
        Write-Host "   = Ya existe; se revisan columnas y vistas." -ForegroundColor DarkGray
    }
    elseif ($PSCmdlet.ShouldProcess($SiteUrl, "Crear lista '$NombreLista'")) {
        $null = New-PnPList -Title $NombreLista -Url $UrlLista -Template GenericList -OnQuickLaunch
        # Historial de versiones: trazabilidad de cambios en datos KYC y consentimientos (arts. 5.2 y 32 RGPD)
        $null = Set-PnPList -Identity $NombreLista -EnableVersioning $true -MajorVersions 100
        $null = Set-PnPField -List $NombreLista -Identity 'Title' -Values @{ Title = 'Nombre o razón social' }
        Write-Host "   + Lista creada (versiones activadas; Título renombrado a 'Nombre o razón social')." -ForegroundColor Green
    }

    if (Get-PnPList -Identity $NombreLista -ErrorAction SilentlyContinue) {
        Add-Columnas -Lista $NombreLista -Columnas $ColumnasClientes
        Add-Vistas   -Lista $NombreLista -Vistas   $VistasClientes

        if ($RestringirPermisos -and $PSCmdlet.ShouldProcess($NombreLista, 'Romper herencia de permisos')) {
            # Principio de minimización del acceso (art. 25 y 32 RGPD): solo quien gestiona clientes
            Set-PnPList -Identity $NombreLista -BreakRoleInheritance -CopyRoleAssignments:$false -ClearSubscopes
            $propietarios = Get-PnPGroup -AssociatedOwnerGroup
            Set-PnPListPermission -Identity $NombreLista -Group $propietarios.Title -AddRole 'Full Control'
            if ($GrupoAcceso) {
                Set-PnPListPermission -Identity $NombreLista -User $GrupoAcceso -AddRole 'Edit'
            }
            Write-Host "   + Permisos restringidos (propietarios$(if ($GrupoAcceso) { " + $GrupoAcceso" }))." -ForegroundColor Green
        }
    }

    Write-Host "`nTerminado. Registro guardado en: $log" -ForegroundColor Cyan
}
catch {
    Write-Host "`nERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Nada de lo ya creado se ha borrado. Corrija el error y vuelva a ejecutar el script: continuará donde se quedó." -ForegroundColor Yellow
    throw
}
finally {
    Stop-Transcript -ErrorAction SilentlyContinue | Out-Null
}
