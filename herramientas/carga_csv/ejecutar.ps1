# Pide la cadena de conexión de Supabase (no se muestra ni se guarda) y ejecuta los scripts indicados, en orden.
# Uso: .\ejecutar.ps1 334 335      (el resultado queda también en ejecutar.log)
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Scripts)
Set-Location -Path $PSScriptRoot
Write-Host ''
Write-Host 'Pegue la cadena de conexion de Supabase (Connect > Connection String > URI > Session pooler) y presione Enter.'
Write-Host 'Puede pegarla tal cual, con [YOUR-DATABASE-PASSWORD]: enseguida se le pide la contrasena de la base de datos.'
Write-Host 'No se mostrara en pantalla ni se guardara.'
$seguro = Read-Host -AsSecureString 'Cadena de conexion'
$env:SUPABASE_DB_URL = [System.Net.NetworkCredential]::new('', $seguro).Password
$env:SUPABASE_DB_URL = $env:SUPABASE_DB_URL.Trim()
# Si lo primero que se pega no es la cadena, se toma como la contrasena de la base y se pide la cadena.
$plana = $null
if (-not $env:SUPABASE_DB_URL.StartsWith('postgres')) {
  $plana = $env:SUPABASE_DB_URL
  Write-Host 'Eso parece la contrasena: se usara como contrasena de la base. Ahora pegue la cadena (la que empieza con postgresql://).'
  $seguro = Read-Host -AsSecureString 'Cadena de conexion'
  $env:SUPABASE_DB_URL = [System.Net.NetworkCredential]::new('', $seguro).Password.Trim()
  if (-not $env:SUPABASE_DB_URL.StartsWith('postgres')) { Write-Host 'La cadena debe empezar con postgresql://'; exit 1 }
}
# Si se pega tal como la da Supabase (con [YOUR-PASSWORD] o [YOUR-DATABASE-PASSWORD]), se usa la contrasena aparte, codificada (admite @ # % / : y otros).
$marca = [regex]::Match($env:SUPABASE_DB_URL, '\[YOUR[-_A-Z]*PASSWORD\]').Value
if ($marca) {
  if (-not $plana) {
    $clave = Read-Host -AsSecureString 'Contrasena de la base de datos'
    $plana = [System.Net.NetworkCredential]::new('', $clave).Password.Trim()
  }
  $env:SUPABASE_DB_URL = $env:SUPABASE_DB_URL.Replace($marca, [System.Uri]::EscapeDataString($plana))
  $plana = $null
}
# Muestra con que usuario y a que servidor se conecta (nunca la contrasena), para revisar errores de autenticacion.
try {
  $u = [System.Uri]$env:SUPABASE_DB_URL
  $usuario = [System.Uri]::UnescapeDataString(($u.UserInfo -split ':')[0])
  Write-Host ("Usuario: {0} - Servidor: {1}:{2} - Base: {3}" -f $usuario, $u.Host, $u.Port, $u.AbsolutePath.TrimStart('/'))
  if ($u.Host -like '*pooler.supabase.com' -and $usuario -notlike 'postgres.*') { Write-Host 'AVISO: en el Session pooler el usuario debe ser postgres.<id del proyecto>. Copie la cadena completa desde Connect.' }
  if ($u.Host -like 'db.*.supabase.co') { Write-Host 'AVISO: es la cadena de Direct connection. Use la de Session pooler (Connect > Connection String > URI > Session pooler).' }
} catch { Write-Host 'La cadena no tiene el formato postgresql://usuario:contrasena@servidor:puerto/base'; exit 1 }
node ejecutar.js @Scripts 2>&1 | Tee-Object -FilePath ejecutar.log
$env:SUPABASE_DB_URL = $null
Write-Host 'FIN'
'FIN' | Out-File -FilePath ejecutar.log -Append -Encoding utf8
