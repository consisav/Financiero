-- 670 · Catálogo de cuentas de 5-06 y 5-07 a partir del de 5-02
--   Crea el catálogo activo de las dos empresas con las mismas cuentas de 5-02 (sin saldos anteriores) y llena las cuentas de Créditos Cooperativa
--   que estén vacías. No cambia un catálogo que ya exista ni una cuenta ya elegida. Requiere 655 y 667. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

do $$
declare v_org bigint; v_de bigint; v_fuente bigint; v_cat bigint; v_niv integer; d record; v_n integer;
begin
  select id, organizacion_id into v_de, v_org from public.localidades where id = 6 and organizacion_id = 5;
  select id into v_fuente from public.catalogos_cuentas where localidad_id = v_de and activo order by version desc limit 1;
  if v_fuente is null then raise notice 'La empresa 5-02 no tiene catálogo: no se copia nada.'; return; end if;
  for d in select id from public.localidades where id in (10, 11) and organizacion_id = v_org order by id loop
    select id into v_cat from public.catalogos_cuentas where localidad_id = d.id and activo order by version desc limit 1;
    if v_cat is null then
      insert into public.catalogos_cuentas (organizacion_id, localidad_id, version, fecha_del, fecha_al, activo)
      select v_org, d.id, 1 + coalesce((select max(version) from public.catalogos_cuentas where localidad_id = d.id), 0), fecha_del, fecha_al, true from public.catalogos_cuentas where id = v_fuente returning id into v_cat;
    elsif exists (select 1 from public.cuentas where catalogo_id = v_cat) then continue; end if;
    -- De la cuenta mayor a la de detalle, para enlazar cada una con su mayor.
    for v_niv in select distinct nivel from public.cuentas where catalogo_id = v_fuente order by 1 loop
      insert into public.cuentas (catalogo_id, codigo, nombre, cuenta_mayor_id, tipo_cuenta_id, integra, nivel, cuenta_anterior, vigente, mascara, mostrar, aplica_centro_costo)
      select v_cat, c.codigo, c.nombre, n.id, c.tipo_cuenta_id, c.integra, c.nivel, c.cuenta_anterior, c.vigente, c.mascara, c.mostrar, c.aplica_centro_costo
      from public.cuentas c left join public.cuentas m on m.id = c.cuenta_mayor_id left join public.cuentas n on n.catalogo_id = v_cat and n.codigo = m.codigo
      where c.catalogo_id = v_fuente and c.nivel = v_niv order by c.codigo;
    end loop;
    select count(*) into v_n from public.cuentas where catalogo_id = v_cat;
    if v_n <> (select count(*) from public.cuentas where catalogo_id = v_fuente) then raise exception 'La copia del catálogo quedó incompleta.'; end if;
  end loop;
end $$;

-- Cuentas de Créditos Cooperativa: solo las vacías que existan en el catálogo activo.
update public.cre_cuentas q set cuenta_codigo = f.cuenta_codigo
from public.cre_cuentas f
where f.localidad_id = 6 and f.concepto = q.concepto and q.localidad_id in (10, 11) and q.organizacion_id = 5 and nullif(trim(q.cuenta_codigo), '') is null and nullif(trim(f.cuenta_codigo), '') is not null
  and exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = q.localidad_id and k.activo and c.codigo = f.cuenta_codigo and c.vigente);
update public.cre_tipos t set cuenta_cartera = '112010102'
where t.localidad_id in (10, 11) and t.organizacion_id = 5 and t.nombre like '%FIDUCIARI%' and t.nombre not like '%HIPOTEC%' and nullif(trim(t.cuenta_cartera), '') is null
  and exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = t.localidad_id and k.activo and c.codigo = '112010102' and c.vigente);
-- Cuentas bancarias que ya traían su código contable y no tenían a qué cuenta ligarse.
update public.cuentas_bancarias b set cuenta_id = c.id
from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id and k.activo
where b.localidad_id in (10, 11) and b.organizacion_id = 5 and k.localidad_id = b.localidad_id and b.cuenta_id is null and c.codigo = trim(b.cuenta_codigo) and c.vigente and not c.integra;
notify pgrst, 'reload schema';
select 'Catálogo de cuentas de 5-06 y 5-07 listo.' resultado;
