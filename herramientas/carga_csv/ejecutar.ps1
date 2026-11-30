# Pide la cadena de conexión de Supabase (no se muestra ni se guarda) y ejecuta los scripts indicados, en orden.
# Uso: .\ejecutar.ps1 334 335      (el resultado queda también en ejecutar.log)
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Scripts)
Set-Location -Path $PSScriptRoot
Write-Host ''
Write-Host 'Pegue la cadena de conexion de Supabase (Connect > Session pooler, con la contrasena de la base) y presione Enter.'
Write-Host 'No se mostrara en pantalla ni se guardara.'
$seguro = Read-Host -AsSecureString 'Cadena de conexion'
$env:SUPABASE_DB_URL = [System.Net.NetworkCredential]::new('', $seguro).Password
if (-not $env:SUPABASE_DB_URL.StartsWith('postgres')) { Write-Host 'La cadena debe empezar con postgresql://'; exit 1 }
node ejecutar.js @Scripts 2>&1 | Tee-Object -FilePath ejecutar.log
$env:SUPABASE_DB_URL = $null
Write-Host 'FIN'
'FIN' | Out-File -FilePath ejecutar.log -Append -Encoding utf8
