-- 734. Cultivo de Tomate: propuesta de cuentas contables y consulta para contador y consulta.
-- Requiere 728 a 733. Se puede repetir: no cambia ninguna cuenta ya asignada ni borra nada.
--   · «Proponer cuentas» busca en el catálogo vigente de la empresa la cuenta de movimiento que corresponde a cada concepto.
--   · No crea cuentas. Lo propuesto queda «por revisar» hasta que un administrador lo confirme o elija otra cuenta.

do $$ begin if to_regclass('public.cul_calidad_formatos') is null then raise exception 'Ejecuta antes los scripts 728 a 733.'; end if; end $$;

alter table public.cul_cuentas add column if not exists por_revisar boolean not null default false;

create or replace function public.cul_cuentas_proponer(p_loc bigint) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_cat bigint; v_cod text; n integer := 0; v_falta text[] := '{}'; r record;
begin
  perform public.cul_exige(v_org);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede asignar las cuentas contables.'; end if;
  select id into v_cat from public.catalogos_cuentas where localidad_id = p_loc and activo order by version desc limit 1;
  if v_cat is null then raise exception 'La empresa no tiene catálogo de cuentas en Contabilidad.'; end if;
  insert into public.cul_cuentas (organizacion_id, localidad_id, concepto, etapa) select v_org, p_loc, x, 0 from unnest(public.cul_conceptos_int()) x on conflict (localidad_id, concepto, etapa) do nothing;
  for r in select c.id, c.concepto from public.cul_cuentas c where c.localidad_id = p_loc and c.etapa = 0 and nullif(trim(c.cuenta_codigo), '') is null order by c.id loop
    v_cod := null;
    -- Primero la cuenta de integración que la empresa ya usa; después, por el nombre.
    select u.codigo into v_cod from (values ('CUENTAS POR COBRAR', 'CXC'), ('CUENTAS POR PAGAR', 'CXP'), ('IVA POR COBRAR', 'IVA_CREDITO'), ('IVA POR PAGAR', 'IVA_DEBITO')) as k(c, clave)
      join public.cuentas_integracion i on i.localidad_id = p_loc and i.clave = k.clave join public.cuentas u on u.catalogo_id = v_cat and u.codigo = trim(i.cuenta_codigo) and u.vigente
      where k.c = r.concepto and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = u.id) limit 1;
    if v_cod is null then
      select u.codigo into v_cod
      from (values
        ('CULTIVO EN PROCESO', 1, '1', '^(CULTIVOS? EN PROCESO|ACTIVOS? BIOLOGICOS?|PLANTACIONES)'), ('CULTIVO EN PROCESO', 2, '1', '^INVENTARIO.*EN PROCESO'),
        ('PRODUCTO COSECHADO', 1, '1', '(COSECHAD|PRODUCTOS? AGRICOLAS?)'), ('PRODUCTO COSECHADO', 2, '1', '^INVENTARIO.*TERMINADOS?'),
        ('COSTO DE VENTA', 1, '5', '^COSTO DE (PRODUCCION|LO|PRODUCTOS?) VENDID'), ('COSTO DE VENTA', 2, '5', '^COSTOS? DE (MERCADERIA VENDIDA|VENTAS?)'),
        ('MANO DE OBRA', 1, '567', '^(MANO DE OBRA|JORNALES)'), ('MANO DE OBRA', 2, '567', '^SUELDOS.*PRODUCCION'), ('MANO DE OBRA', 3, '567', '^SUELDOS.*ADMINISTRACION'), ('MANO DE OBRA', 4, '567', '^SUELDOS'),
        ('INSUMOS', 1, '1', '^INVENTARIO.*(INSUMOS|SUMINISTROS)'), ('INSUMOS', 2, '1', '^INVENTARIO.*MATERIA'),
        ('MATERIAL DE SIEMBRA', 1, '1', '(SEMILLA|PILONES|SIEMBRA)'), ('MATERIAL DE SIEMBRA', 2, '1', '^INVENTARIO.*MATERIAS? PRIMAS?'),
        ('FITOSANITARIOS', 1, '1', '(FITOSANITARI|AGROQUIMIC|PLAGUICIDA)'), ('FITOSANITARIOS', 2, '1', '^INVENTARIO.*MATERIAS? PRIMAS?'),
        ('FERTILIZANTES', 1, '1', '(FERTILIZANTE|ABONOS)'), ('FERTILIZANTES', 2, '1', '^INVENTARIO.*MATERIAS? PRIMAS?'),
        ('SANITIZACIÓN E INOCUIDAD', 1, '1', '(SANITIZ|INOCUIDAD|DESINFECT)'), ('SANITIZACIÓN E INOCUIDAD', 2, '1', '^INVENTARIO.*(INSUMOS|SUMINISTROS)'),
        ('RIEGO Y ENERGÍA', 1, '567', '(RIEGO)'), ('RIEGO Y ENERGÍA', 2, '567', '^ENERGIA ELECTRICA'), ('RIEGO Y ENERGÍA', 3, '567', 'ENERGIA ELECTRICA'),
        ('EMPAQUE', 1, '1', '(EMPAQUE)'), ('EMPAQUE', 2, '1', '^INVENTARIO.*(INSUMOS|SUMINISTROS)'),
        ('TRANSPORTE', 1, '567', '^(FLETES|TRANSPORTES?)'), ('TRANSPORTE', 2, '567', '(FLETES|TRANSPORTE)'),
        ('EXPORTACIÓN', 1, '567', '^GASTOS.*EXPORTACION'), ('EXPORTACIÓN', 2, '567', '^FLETES.*VENTAS?'), ('EXPORTACIÓN', 3, '567', 'FLETES'),
        ('OTROS', 1, '567', '^(OTROS GASTOS|GASTOS (VARIOS|DIVERSOS))'), ('OTROS', 2, '567', '^MANTENIMIENTO Y REPARACION'),
        ('DEPRECIACIÓN', 1, '567', '^DEPRECIACION.*(AGRICOLA|PRODUCCION)'), ('DEPRECIACIÓN', 2, '567', '^DEPRECIACION.*ADMINISTRACION'), ('DEPRECIACIÓN', 3, '567', 'DEPRECIACION'),
        ('CAJA', 1, '1', '^CAJA GENERAL'), ('CAJA', 2, '1', '^CAJA'),
        ('CUENTAS POR PAGAR', 1, '2', '^PROVEEDORES LOCALES'), ('CUENTAS POR PAGAR', 2, '2', '^(PROVEEDORES|CUENTAS POR PAGAR)'),
        ('CUENTAS POR COBRAR', 1, '1', '^CLIENTES( LOCALES)?$'), ('CUENTAS POR COBRAR', 2, '1', '^(CLIENTES|CUENTAS POR COBRAR)'),
        ('IVA POR COBRAR', 1, '1', '^IVA (POR COBRAR|CREDITO)'), ('IVA POR PAGAR', 1, '2', '^IVA ?-? ?(POR PAGAR|DEBITO)'),
        ('VENTAS DE TOMATE', 1, '4', '(TOMATE|HORTALIZAS|AGRICOLAS?)'), ('VENTAS DE TOMATE', 2, '4', '^VENTAS? LOCAL'), ('VENTAS DE TOMATE', 3, '4', '^VENTAS?$'),
        ('VENTAS DE EXPORTACIÓN', 1, '4', '^(VENTAS?|INGRESOS).*EXPORTACION'), ('DIFERENCIAL CAMBIARIO', 1, '478', '^DIFERENCIAL CAMBIARIO A FAVOR'), ('DIFERENCIAL CAMBIARIO', 2, '478', 'DIFERENCIAL CAMBIARIO'),
        ('INVERSIÓN · ESTRUCTURAS', 1, '1', '^(INVERNADERO|ESTRUCTURAS)'), ('INVERSIÓN · ESTRUCTURAS', 2, '1', '^(EDIFICIOS|CONSTRUCCIONES|INMUEBLES)'),
        ('INVERSIÓN · SISTEMA DE RIEGO', 1, '1', '(RIEGO)'), ('INVERSIÓN · SISTEMA DE RIEGO', 2, '1', '^MAQUINARIA'),
        ('INVERSIÓN · MAQUINARIA Y EQUIPO', 1, '1', '^MAQUINARIA'),
        ('INVERSIÓN · OTROS ACTIVOS', 1, '1', '^HERRAMIENTAS'), ('INVERSIÓN · OTROS ACTIVOS', 2, '1', '^(MOBILIARIO|OTROS ACTIVOS)'),
        ('DEPRECIACIÓN ACUMULADA', 1, '1', '^DEP.*ACUM.*MAQUINARIA'), ('DEPRECIACIÓN ACUMULADA', 2, '1', '^DEP.*ACUM')
      ) as p(concepto, orden, clase, patron)
      join public.cuentas u on u.catalogo_id = v_cat and u.vigente and position(left(u.codigo, 1) in p.clase) > 0 and translate(upper(u.nombre), 'ÁÉÍÓÚÜ', 'AEIOUU') ~ p.patron
      where p.concepto = r.concepto and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = u.id)
      order by p.orden, u.codigo limit 1;
    end if;
    if v_cod is null then v_falta := array_append(v_falta, r.concepto);
    else update public.cul_cuentas set cuenta_codigo = v_cod, por_revisar = true where id = r.id; n := n + 1; end if;
  end loop;
  return jsonb_build_object('puestas', n, 'faltan', to_jsonb(v_falta));
end;
$f$;

create or replace function public.cul_cuentas_confirmar(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin
  perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc));
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede confirmar las cuentas contables.'; end if;
  update public.cul_cuentas set por_revisar = false where localidad_id = p_loc and por_revisar; get diagnostics n = row_count; return n;
end;
$f$;
-- Elegir otra cuenta a mano cuenta como revisión.
create or replace function public.cul_cuenta_revisada_int() returns trigger language plpgsql set search_path = '' as $f$
begin if new.cuenta_codigo is distinct from old.cuenta_codigo and old.por_revisar then new.por_revisar := false; end if; return new; end;
$f$;
drop trigger if exists cul_cuentas_b_revisada on public.cul_cuentas;
create trigger cul_cuentas_b_revisada before update on public.cul_cuentas for each row execute function public.cul_cuenta_revisada_int();

revoke all on function public.cul_cuentas_proponer(bigint), public.cul_cuentas_confirmar(bigint), public.cul_cuenta_revisada_int() from public, anon, authenticated;
grant execute on function public.cul_cuentas_proponer(bigint), public.cul_cuentas_confirmar(bigint) to authenticated;

-- Contador y consulta ven el módulo sin poder cambiarlo, igual que los demás módulos de operación.
insert into public.rol_modulos (rol_id, modulo, puede_ver, puede_editar) select id, 'cultivo', true, false from public.roles where id in ('contador', 'consulta') on conflict (rol_id, modulo) do nothing;

notify pgrst, 'reload schema';
select 'Cultivo de Tomate: propuesta de cuentas instalada. Úsala en Catálogos › Cuentas contables y confírmala con tu contador.' resultado;
