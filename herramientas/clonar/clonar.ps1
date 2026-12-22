# Clona la base de Supabase del Financiero (estructura, datos, usuarios) y los archivos de Storage a un proyecto NUEVO y vacío.
# El proyecto de origen solo se lee: no se modifica nada en él.
# Las cadenas de conexión y las llaves se piden aquí, no se muestran ni se guardan.
# Requisitos: Docker Desktop abierto, Supabase CLI y Node.js (ya instalados en este equipo).
# Uso:
#   .\clonar.ps1 base        exporta la base de origen y la carga en el proyecto nuevo
#   .\clonar.ps1 archivos    copia los archivos de los buckets de Storage
#   .\clonar.ps1 todo        las dos cosas, en ese orden
param(
  [Parameter(Mandatory = $true)][ValidateSet('base', 'archivos', 'todo')][string]$Paso,
  [string]$Carpeta = 'D:\clon_financiero'
)
$ErrorActionPreference = 'Continue'  # los mensajes de docker/psql por stderr no deben cortar el script; los errores se revisan con $LASTEXITCODE
$IMAGEN = 'public.ecr.aws/supabase/postgres:17.6.1.167'
Set-Location -Path $PSScriptRoot

function Leer-Secreto([string]$texto) {
  $s = Read-Host -AsSecureString $texto
  return [System.Net.NetworkCredential]::new('', $s).Password.Trim()
}

function Leer-Cadena([string]$cual) {
  Write-Host ''
  Write-Host "Cadena de conexion del proyecto $cual (Connect > Session pooler). Puede traer [YOUR-PASSWORD]."
  $c = Leer-Secreto "Cadena $cual"
  if (-not $c.StartsWith('postgres')) { throw 'La cadena debe empezar con postgresql://' }
  if ($c -match '\[YOUR-PASSWORD\]') {
    $p = Leer-Secreto "Contrasena de la base del proyecto $cual"
    $c = $c.Replace('[YOUR-PASSWORD]', [uri]::EscapeDataString($p))
  }
  return $c
}

function Psql-Destino([string]$sql) {
  $r = docker run --rm -e DESTINO --entrypoint psql $IMAGEN $env:DESTINO -X -At -v ON_ERROR_STOP=1 -c $sql
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo conectar al proyecto nuevo.' }
  return ($r | Select-Object -Last 1)
}

function Clonar-Base {
  New-Item -ItemType Directory -Force $Carpeta | Out-Null
  $env:ORIGEN = Leer-Cadena 'ORIGEN (Contable)'
  $env:DESTINO = Leer-Cadena 'DESTINO (proyecto nuevo)'
  try {
    if ($env:ORIGEN -eq $env:DESTINO) { throw 'Origen y destino son la misma base. No se hizo nada.' }

    # Protección: el destino debe estar vacío (sin tablas propias en public).
    $n = Psql-Destino "select count(*) from information_schema.tables where table_schema = 'public'"
    if ([int]$n -gt 0) { throw "El proyecto nuevo ya tiene $n tablas en public. Solo se carga en un proyecto vacio. No se hizo nada." }

    Write-Host ''
    Write-Host '1/4 Exportando roles...'
    supabase db dump --db-url "$env:ORIGEN" -f "$Carpeta\roles.sql" --role-only
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la exportacion de roles.' }
    Write-Host '2/4 Exportando estructura (tablas, funciones, politicas)...'
    supabase db dump --db-url "$env:ORIGEN" -f "$Carpeta\esquema.sql"
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la exportacion de la estructura.' }
    Write-Host '3/4 Exportando datos (incluye usuarios)... puede tardar varios minutos.'
    supabase db dump --db-url "$env:ORIGEN" -f "$Carpeta\datos.sql" --use-copy --data-only
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la exportacion de los datos.' }

    Write-Host '4/4 Cargando en el proyecto nuevo (una sola transaccion: si algo falla no queda nada a medias)...'
    docker run --rm -e DESTINO -v "${Carpeta}:/d" -w /d --entrypoint sh $IMAGEN -c 'psql "$DESTINO" -X --single-transaction -v ON_ERROR_STOP=1 -q -f roles.sql -f esquema.sql -c "SET session_replication_role = replica" -f datos.sql' 2>&1 | Tee-Object -FilePath "$Carpeta\carga.log"
    if ($LASTEXITCODE -ne 0) { throw "Fallo la carga. No quedo nada cargado. Revise $Carpeta\carga.log" }

    $t = Psql-Destino "select count(*) from information_schema.tables where table_schema = 'public'"
    $u = Psql-Destino 'select count(*) from auth.users'
    Write-Host ''
    Write-Host "Base clonada: $t tablas en public, $u usuarios."
  } finally {
    $env:ORIGEN = $null; $env:DESTINO = $null
  }
}

function Clonar-Archivos {
  Write-Host ''
  Write-Host 'Para los archivos se usan la URL y la llave SECRETA (Settings > API Keys > Secret keys, o service_role) de cada proyecto.'
  Write-Host 'Se usan solo en esta ventana: no se muestran ni se guardan.'
  $env:ORIGEN_URL = (Read-Host 'URL del proyecto ORIGEN (https://xxxx.supabase.co)').Trim()
  $env:ORIGEN_KEY = Leer-Secreto 'Llave secreta ORIGEN'
  $env:DESTINO_URL = (Read-Host 'URL del proyecto DESTINO (https://yyyy.supabase.co)').Trim()
  $env:DESTINO_KEY = Leer-Secreto 'Llave secreta DESTINO'
  try {
    node "$PSScriptRoot\copiar_archivos.js" 2>&1 | Tee-Object -FilePath "$PSScriptRoot\archivos.log"
    if ($LASTEXITCODE -ne 0) { throw "La copia de archivos termino con errores. Revise $PSScriptRoot\archivos.log" }
  } finally {
    $env:ORIGEN_URL = $null; $env:ORIGEN_KEY = $null; $env:DESTINO_URL = $null; $env:DESTINO_KEY = $null
  }
}

try {
  if ($Paso -in 'base', 'todo') { Clonar-Base }
  if ($Paso -in 'archivos', 'todo') { Clonar-Archivos }
  Write-Host 'FIN'
} catch {
  Write-Host ''
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
