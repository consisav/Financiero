# Copia la estructura de la base (sin datos de movimientos) a una carpeta local para probar los scripts de migración antes de aplicarlos.
# Solo lectura. Pide la cadena de conexión (no se muestra ni se guarda) y usa Docker (imagen de Postgres de Supabase).
# Uso: .\esquema.ps1 "C:\carpeta\de\salida"
param([Parameter(Mandatory = $true)][string]$Salida)
Set-Location -Path $PSScriptRoot
New-Item -ItemType Directory -Force $Salida | Out-Null
Write-Host ''
Write-Host 'Pegue la cadena de conexion de Supabase (Connect > Session pooler, con la contrasena de la base) y presione Enter.'
Write-Host 'No se mostrara en pantalla ni se guardara.'
$seguro = Read-Host -AsSecureString 'Cadena de conexion'
$env:URL = [System.Net.NetworkCredential]::new('', $seguro).Password
if (-not $env:URL.StartsWith('postgres')) { Write-Host 'La cadena debe empezar con postgresql://'; exit 1 }
docker run --rm -e URL -v "${PSScriptRoot}:/h" -v "${Salida}:/salida" --entrypoint sh public.ecr.aws/supabase/postgres:17.6.1.167 /h/esquema.sh 2>&1 | Tee-Object -FilePath esquema.log
$env:URL = $null
Write-Host 'FIN'
'FIN' | Out-File -FilePath esquema.log -Append -Encoding utf8
