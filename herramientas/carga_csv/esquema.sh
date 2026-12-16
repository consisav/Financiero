#!/bin/sh
# Se ejecuta dentro del contenedor de Postgres (lo llama esquema.ps1). Lee la cadena de conexión de la variable URL (no se muestra).
# Saca en /salida: la estructura de public (sin datos), los datos de las tablas chicas (catálogos, hasta 20 000 filas)
# y un resumen de lo que ya tiene la organización 13. Solo lectura: no cambia nada en la base.
set -e
pg_dump --schema-only --no-owner --no-privileges -n public "$URL" > /salida/esquema_public.sql
T=$(psql "$URL" -Atc "select string_agg('-t public.' || quote_ident(c.relname), ' ') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.reltuples between 0 and 20000")
pg_dump --data-only --no-owner --no-privileges --disable-triggers $T "$URL" > /salida/datos_catalogos.sql
psql "$URL" -c "select o.codigo, o.nombre, o.organizacion_anterior, (select count(*) from public.localidades l where l.organizacion_id = o.id) as empresas from public.organizaciones o order by o.codigo" > /salida/resumen_organizaciones.txt || true
psql "$URL" -c "select l.codigo, l.correlativo, l.nombre_comercial, (select count(*) from public.cuentas c where c.localidad_id = l.id) as cuentas, (select count(*) from public.partidas p where p.localidad_id = l.id) as partidas from public.localidades l join public.organizaciones o on o.id = l.organizacion_id where o.codigo = 13 order by l.correlativo" >> /salida/resumen_organizaciones.txt || true
echo LISTO
