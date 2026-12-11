-- Nóminas › Catálogos › Unidades organizacionales (antes «Departamentos»): áreas administrativas o funcionales de
-- la empresa, como el catálogo UNIDADES ORGANIZACIONALES / DEPARTAMENTOS del sistema anterior (unidad, nombre y
-- descripción). Sigue siendo la tabla nom_departamentos (empleados, puestos y planillas no cambian).
--   1. Agrega la columna «descripcion».
--   2. TECNOALSA S.A. (4-01): quita los 22 departamentos geográficos de Guatemala que se cargaron por error y pone
--      sus unidades: 1 ADMINISTRACION, 2 CONTABILIDAD, 3 TECNICO, 4 VENTAS.
--      Un departamento geográfico que ya use algún registro (empleado, puesto, planilla…) no se borra: se desactiva
--      y su código pasa a 900 + código, para dejar libres los códigos 1 a 4.
-- Se puede ejecutar más de una vez.

alter table public.nom_departamentos add column if not exists descripcion text;

do $$
declare
  v_loc bigint; v_org bigint;
  d record; r record; n bigint; usado boolean;
  geo text[] := array['ALTA VERAPAZ', 'BAJA VERAPAZ', 'CHIMALTENANGO', 'CHIQUIMULA', 'EL PROGRESO', 'ESCUINTLA', 'GUATEMALA',
    'HUEHUETENANGO', 'IZABAL', 'JALAPA', 'JUTIAPA', 'PETEN', 'QUETZALTENANGO', 'QUICHE', 'RETALHULEU', 'SACATEPEQUEZ',
    'SAN MARCOS', 'SANTA ROSA', 'SOLOLA', 'SUCHITEPEQUEZ', 'TOTONICAPAN', 'ZACAPA'];
  borrados int := 0; desactivados int := 0;
begin
  select id, organizacion_id into v_loc, v_org from public.localidades where codigo = '4-01' and nombre_comercial ilike 'TECNOALSA%' limit 1;
  if v_loc is null then raise notice 'No se encontró TECNOALSA S.A. (4-01): solo se agregó la columna descripcion.'; return; end if;

  for d in
    select id, codigo, nombre from public.nom_departamentos
    where localidad_id = v_loc
      and upper(translate(trim(nombre), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = any(geo)
  loop
    -- ¿Lo usa algún registro? (cualquier llave foránea hacia nom_departamentos)
    usado := false;
    for r in
      select c.relname as tabla, a.attname as columna
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f' and k.confrelid = 'public.nom_departamentos'::regclass and array_length(k.conkey, 1) = 1
    loop
      execute format('select count(*) from public.%I where %I = $1', r.tabla, r.columna) into n using d.id;
      if n > 0 then usado := true; exit; end if;
    end loop;
    if usado then
      update public.nom_departamentos set activo = false, codigo = 900 + d.codigo where id = d.id and codigo < 900;
      desactivados := desactivados + 1;
    else
      delete from public.nom_departamentos where id = d.id;
      borrados := borrados + 1;
    end if;
  end loop;

  insert into public.nom_departamentos (organizacion_id, localidad_id, codigo, nombre, activo)
  select v_org, v_loc, u.codigo, u.nombre, true
  from (values (1, 'ADMINISTRACION'), (2, 'CONTABILIDAD'), (3, 'TECNICO'), (4, 'VENTAS')) as u (codigo, nombre)
  where not exists (select 1 from public.nom_departamentos x where x.localidad_id = v_loc and (x.codigo = u.codigo or upper(x.nombre) = u.nombre));

  raise notice 'TECNOALSA: % departamentos geográficos borrados, % desactivados (en uso).', borrados, desactivados;
end;
$$;

notify pgrst, 'reload schema';
select codigo, nombre, activo from public.nom_departamentos
where localidad_id = (select id from public.localidades where codigo = '4-01' and nombre_comercial ilike 'TECNOALSA%' limit 1)
order by codigo;
