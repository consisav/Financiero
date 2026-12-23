-- 585 · Verificación (solo lectura) de los scripts 580 a 584: Parámetros de cargas, sucursal de las transacciones,
-- sucursal y transacción de la Carga SAT, varias cuentas contables y su alcance. Cada fila dice «Correcto» o «FALTA».
-- No cambia nada; puede ejecutarse cuantas veces se quiera.
with col (t, c) as (select table_name, column_name from information_schema.columns where table_schema = 'public'),
fn (n, src) as (select p.proname, p.prosrc from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'),
trg (t, n) as (select c.relname, g.tgname from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and not g.tgisinternal),
pol (t, n) as (select tablename, policyname from pg_policies where schemaname = 'public'),
con (n) as (select conname from pg_constraint),
x (orden, script, verificacion, ok) as (
  select 1, '580', 'Tabla parametros_cargas', exists (select 1 from col where t = 'parametros_cargas' and c = 'destino')
  union all select 2, '580', 'Columnas de cuentas y transacción', (select count(*) from col where t = 'parametros_cargas' and c in ('caja_id', 'aplica_sucursales', 'consultar_transaccion', 'transaccion_id', 'cuenta_gasto_id', 'cuenta_iva_id', 'cuenta_otros_impuestos_id', 'cuenta_proveedores_id', 'cuenta_caja_id', 'centro_costo_id')) = 10
  union all select 3, '580', 'Validación (trigger) de parametros_cargas', exists (select 1 from fn where n = 'preparar_parametros_cargas') and exists (select 1 from trg where t = 'parametros_cargas')
  union all select 4, '580', 'Permisos (RLS) de parametros_cargas', (select count(*) from pol where t = 'parametros_cargas') >= 3
  union all select 5, '580', 'Función parametros_carga_de', exists (select 1 from fn where n = 'parametros_carga_de')
  union all select 6, '580', 'Propuesta contable usa los parámetros', exists (select 1 from fn where n = 'carga_sat_detalle_propuesto' and src ilike '%parametros_carga_de%')
  union all select 7, '581', 'transacciones_contables.sucursal (número)', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'transacciones_contables' and column_name = 'sucursal' and data_type = 'integer')
  union all select 8, '581', 'Sin la columna anterior sucursal_id', not exists (select 1 from col where t = 'transacciones_contables' and c = 'sucursal_id')
  union all select 9, '581', 'Sucursal mayor que cero (restricción)', exists (select 1 from con where n = 'transacciones_contables_sucursal_positiva')
  union all select 10, '582', 'cargas_sat.sucursal y transaccion_id', (select count(*) from col where t = 'cargas_sat' and c in ('sucursal', 'transaccion_id')) = 2
  union all select 11, '582', 'Validación de la transacción de la carga', exists (select 1 from fn where n = 'validar_transaccion_carga_sat') and exists (select 1 from trg where t = 'cargas_sat' and n = 'cargas_sat_transaccion')
  union all select 12, '582', 'Propuesta usa la transacción de la carga', exists (select 1 from fn where n = 'carga_sat_detalle_propuesto' and src ilike '%to_jsonb(c)->>''transaccion_id''%')
  union all select 13, '583', 'parametros_cargas.aplica_varias_cuentas', exists (select 1 from col where t = 'parametros_cargas' and c = 'aplica_varias_cuentas')
  union all select 14, '583', 'Campos de distribución en carga_sat_lineas', (select count(*) from col where t = 'carga_sat_lineas' and c in ('cuenta2_id', 'valor2', 'cuenta3_id', 'valor3', 'cuenta4_id', 'valor4', 'cuenta_diferencia_id', 'valor_diferencia')) = 8
  union all select 15, '583', 'Validación de la distribución', exists (select 1 from fn where n = 'validar_distribucion_carga_sat') and exists (select 1 from trg where t = 'carga_sat_lineas' and n = 'carga_sat_lineas_distribucion')
  union all select 16, '583', 'Propuesta reparte el gasto en varias cuentas', exists (select 1 from fn where n = 'carga_sat_detalle_propuesto' and src ilike '%cuenta2_id%')
  union all select 17, '584', 'parametros_cargas.varias_cuentas_alcance', exists (select 1 from col where t = 'parametros_cargas' and c = 'varias_cuentas_alcance') and exists (select 1 from con where n = 'parametros_cargas_varias_cuentas_alcance')
  union all select 18, '584', 'parametros_carga_de con alcance del grupo', exists (select 1 from fn where n = 'parametros_carga_de' and src ilike '%varias_cuentas_alcance%')
)
select script, verificacion, case when ok then 'Correcto' else 'FALTA' end as resultado from x
union all
select 'Total', (select count(*) filter (where ok) from x) || ' de ' || (select count(*) from x) || ' verificaciones correctas',
  case when (select bool_and(ok) from x) then 'Todo aplicado' else 'Revisar las filas con FALTA' end
order by 1, 2;
