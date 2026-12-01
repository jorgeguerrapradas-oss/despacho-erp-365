<#
.SYNOPSIS
    Deshace lo creado por Crear-ListaClientes.ps1: envía la lista "Clientes" a la papelera.

.DESCRIPTION
    - Envía la lista a la PAPELERA DE RECICLAJE del sitio (recuperable durante 93 días).
    - SEGURIDAD: si la lista tiene elementos, NO la borra salvo que se añada -IncluirConContenido.
      Ojo: la documentación de diligencia debida debe conservarse 10 años
      (art. 25 Ley 10/2010). No borre una lista con clientes reales sin exportarla antes.
    - Pide confirmación antes de borrar. Admite -WhatIf.

.EXAMPLE
    .\Revertir-ListaClientes.ps1 -SiteUrl https://midespacho.sharepoint.com/sites/Clientes -ClientId <id> -WhatIf
#>
[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
    [Parameter(Mandatory = $true)][string]$SiteUrl,
    [Parameter(Mandatory = $true)][string]$ClientId,
    [switch]$IncluirConContenido
)

$ErrorActionPreference = 'Stop'
$NombreLista = 'Clientes'   # Debe coincidir con Crear-ListaClientes.ps1

$log = Join-Path $PSScriptRoot ("Revertir-ListaClientes_{0:yyyyMMdd_HHmmss}.log" -f (Get-Date))
Start-Transcript -Path $log -WhatIf:$false | Out-Null
try {
    Write-Host "Conectando a $SiteUrl ..." -ForegroundColor Cyan
    Connect-PnPOnline -Url $SiteUrl -ClientId $ClientId -Interactive

    $l = Get-PnPList -Identity $NombreLista -ErrorAction SilentlyContinue
    if (-not $l) {
        Write-Host "   = '$NombreLista' no existe; nada que hacer." -ForegroundColor DarkGray
    }
    elseif ($l.ItemCount -gt 0 -and -not $IncluirConContenido) {
        Write-Host "   ! '$NombreLista' contiene $($l.ItemCount) elemento(s). NO se borra." -ForegroundColor Red
        Write-Host "     Exporte antes los datos (art. 25 Ley 10/2010) y repita con -IncluirConContenido." -ForegroundColor Red
    }
    elseif ($PSCmdlet.ShouldProcess($NombreLista, "Enviar a la papelera de reciclaje ($($l.ItemCount) elementos)")) {
        $null = Remove-PnPList -Identity $NombreLista -Recycle -Force
        Write-Host "   - '$NombreLista' enviada a la papelera de reciclaje." -ForegroundColor Yellow
    }
    Write-Host "`nTerminado. Registro guardado en: $log" -ForegroundColor Cyan
}
finally {
    Stop-Transcript -ErrorAction SilentlyContinue | Out-Null
}
