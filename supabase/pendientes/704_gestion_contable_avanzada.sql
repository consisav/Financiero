-- 704 · Gestión contable y administrativa avanzada (elementos que faltaban frente a Sage 50 / Peachtree).
--   1) Auditoría de cambios: bitácora automática de lo que se modifica o elimina (valor anterior y nuevo) y revisión contable interna.
--   2) Consolidación de empresas: saldos por empresa y eliminaciones entre compañías.
--   3) Cotizaciones de venta y su paso a Ventas Inteligentes; pedidos pendientes de existencia.
--   4) Proyectos: fases, presupuesto, costos, órdenes de cambio, cobros por avance, retención y seguros de subcontratistas.
--   5) Simulador de flujo de efectivo: saldo de bancos, cobros y pagos por vencer.
--   6) Valuación del inventario por método: promedio, PEPS y UEPS.
--   No genera pólizas ni cambia datos existentes. Se puede repetir.

-- Permiso de lectura o edición por empresa y módulo del rol.
create or replace function public.gestion_ve(p_org bigint, p_modulos text[], p_editar boolean default false) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.es_superadmin_global() or (p_org = any (public.mis_organizaciones()) and (not p_editar or public.puede_editar_catalogos()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = any (p_modulos) and r.puede_ver and (r.puede_editar or not p_editar)));
$$;
revoke all on function public.gestion_ve(bigint, text[], boolean) from public, anon;
grant execute on function public.gestion_ve(bigint, text[], boolean) to authenticated;

-- ===== 1) Bitácora de cambios =====
create table if not exists public.bitacora_cambios (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  organizacion_id bigint, localidad_id bigint,
  tabla text not null, registro_id bigint, referencia text,
  accion text not null check (accion in ('MODIFICÓ', 'ELIMINÓ')),
  usuario_id uuid, usuario text,
  cambios jsonb not null default '{}'
);
create index if not exists bitacora_cambios_loc_idx on public.bitacora_cambios (localidad_id, fecha desc);
create index if not exists bitacora_cambios_org_idx on public.bitacora_cambios (organizacion_id, fecha desc) where localidad_id is null;
create index if not exists bitacora_cambios_ref_idx on public.bitacora_cambios (tabla, referencia, fecha desc);
alter table public.bitacora_cambios enable row level security;
revoke all on public.bitacora_cambios from anon, authenticated;
grant select on public.bitacora_cambios to authenticated;
drop policy if exists "bitacora_cambios: leer" on public.bitacora_cambios;
create policy "bitacora_cambios: leer" on public.bitacora_cambios for select to authenticated using (public.gestion_ve(organizacion_id, array['contabilidad']));

-- Solo lo que cambia una persona desde el sistema: las cargas por script no tienen usuario. Nunca detiene la operación.
create or replace function public.registrar_cambio() returns trigger
language plpgsql security definer set search_path to '' as $$
declare a jsonb; n jsonb; c jsonb; v_uid uuid := (select auth.uid()); v_org bigint; v_loc bigint; v_ref text; v_id bigint; b public.bitacora_cambios;
begin
  if v_uid is null then return null; end if;
  begin
    if tg_op = 'INSERT' then a := to_jsonb(new); else a := to_jsonb(old); end if;
    if tg_op = 'UPDATE' then
      n := to_jsonb(new);
      select jsonb_object_agg(x.key, jsonb_build_array(x.value, n -> x.key)) into c from jsonb_each(a) x
        where x.value is distinct from n -> x.key
          and x.key not in ('modificado_por', 'modificado_por_nombre', 'modificado_en', 'saldo', 'pagado', 'cheques_utilizados', 'partida_id', 'total_debe', 'total_haber')
          and x.key !~ '_anterior$';
      if c is null then return null; end if;
    elsif tg_op = 'DELETE' then
      select jsonb_object_agg(x.key, jsonb_build_array(x.value, null)) into c from jsonb_each(a) x
        where x.value not in ('null'::jsonb, '""'::jsonb, 'false'::jsonb) and x.key !~ '(_anterior|^creado_.*|^modificado_.*)$';
    end if;
    v_id := (a ->> 'id')::bigint; v_org := (a ->> 'organizacion_id')::bigint; v_loc := (a ->> 'localidad_id')::bigint;
    if tg_table_name = 'partida_lineas' then
      select p.organizacion_id, p.localidad_id, 'Partida ' || p.mes || '-' || p.numero || '/' || p.anio || ' línea ' || (a ->> 'linea') into v_org, v_loc, v_ref from public.partidas p where p.id = (a ->> 'partida_id')::bigint;
    elsif tg_table_name = 'factura_venta_lineas' then
      select f.organizacion_id, f.localidad_id, 'Factura ' || coalesce(f.numero_dte, f.numero::text) || ' línea ' || (a ->> 'linea') into v_org, v_loc, v_ref from public.facturas_venta f where f.id = (a ->> 'factura_id')::bigint;
    elsif tg_table_name = 'cuentas' then
      select k.organizacion_id, k.localidad_id into v_org, v_loc from public.catalogos_cuentas k where k.id = (a ->> 'catalogo_id')::bigint;
    elsif tg_table_name = 'producto_precios' then
      select p.organizacion_id, p.localidad_id, p.codigo || ' · ' || p.nombre || ' · tipo de precio ' || coalesce(a ->> 'tipo_precio_id', '') into v_org, v_loc, v_ref from public.productos p where p.id = (a ->> 'producto_id')::bigint;
    end if;
    -- Al eliminar el documento completo, sus líneas ya no lo encuentran: basta con el registro del documento.
    if v_org is null then return null; end if;
    -- Al guardar una partida o los precios de un producto se quitan y se vuelven a poner sus líneas: si quedó igual, no hubo cambio;
    -- si cambió, se anota como modificación con el valor de antes y el nuevo.
    if tg_op = 'INSERT' then
      select * into b from public.bitacora_cambios x where x.tabla = tg_table_name and x.referencia = left(v_ref, 240) and x.accion = 'ELIMINÓ' and x.usuario_id = v_uid and x.fecha > now() - interval '5 minutes' order by x.fecha desc limit 1;
      if b.id is null then
        -- Línea nueva en una partida que ya existía.
        if tg_table_name = 'partida_lineas' and exists (select 1 from public.partidas p where p.id = (a ->> 'partida_id')::bigint and coalesce(p.creado_en, '2000-01-01') < now() - interval '5 minutes') then
          insert into public.bitacora_cambios (organizacion_id, localidad_id, tabla, registro_id, referencia, accion, usuario_id, usuario, cambios)
          select v_org, v_loc, tg_table_name, v_id, left(v_ref, 240), 'MODIFICÓ', v_uid, (select p.nombre from public.perfiles p where p.id = v_uid), jsonb_object_agg(k, jsonb_build_array(null, a -> k)) from unnest(array['cuenta_id', 'centro_id', 'concepto', 'debe', 'haber']) k where a -> k not in ('null'::jsonb, '""'::jsonb);
        end if;
        return null;
      end if;
      select jsonb_object_agg(k, jsonb_build_array(b.cambios -> k -> 0, a -> k)) into c from (select jsonb_object_keys(b.cambios) k union select key from jsonb_each(a) where value not in ('null'::jsonb, '""'::jsonb, 'false'::jsonb)) z
        where k not in ('id', 'fecha', 'fecha_ingresa', 'fecha_modifica', 'usuario_ingresa', 'usuario_modifica', 'tipo_int_centro') and k !~ '(_anterior|^creado_.*|^modificado_.*)$'
          and coalesce(b.cambios -> k -> 0, 'null'::jsonb) is distinct from coalesce(a -> k, 'null'::jsonb) and not (coalesce(b.cambios -> k -> 0, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb, 'false'::jsonb) and a -> k in ('null'::jsonb, '""'::jsonb, 'false'::jsonb));
      if c is null then delete from public.bitacora_cambios x where x.id = b.id;
      else update public.bitacora_cambios x set accion = 'MODIFICÓ', registro_id = v_id, cambios = c where x.id = b.id; end if;
      return null;
    end if;
    v_ref := coalesce(v_ref, case tg_table_name
      when 'partidas' then 'Partida ' || (a ->> 'mes') || '-' || (a ->> 'numero') || '/' || (a ->> 'anio')
      when 'facturas_venta' then 'Factura ' || coalesce(a ->> 'numero_dte', a ->> 'numero') || ' · ' || coalesce(a ->> 'nombre', '')
      when 'recibos_venta' then 'Recibo ' || coalesce(a ->> 'numero', a ->> 'recibo_fisico', '') || ' · ' || coalesce(a ->> 'nombre', '')
      when 'movimientos_bancarios' then coalesce(a ->> 'tipo', '') || ' ' || coalesce(a ->> 'numero_documento', a ->> 'folio', '') || ' · ' || coalesce(a ->> 'tercero_nombre', '')
      when 'compras' then 'Compra ' || coalesce(a ->> 'serie', '') || ' ' || coalesce(a ->> 'documento', '') || ' · ' || coalesce(a ->> 'proveedor_nombre', '')
      when 'cuentas' then (a ->> 'codigo') || ' · ' || (a ->> 'nombre')
      when 'cuentas_bancarias' then coalesce(a ->> 'numero', '') || ' · ' || coalesce(a ->> 'nombre', '')
      else coalesce(a ->> 'codigo', '') || ' · ' || coalesce(a ->> 'nombre', a ->> 'nombre_comercial', a ->> 'descripcion', '') end);
    insert into public.bitacora_cambios (organizacion_id, localidad_id, tabla, registro_id, referencia, accion, usuario_id, usuario, cambios)
    values (v_org, v_loc, tg_table_name, v_id, left(v_ref, 240), case when tg_op = 'DELETE' then 'ELIMINÓ' else 'MODIFICÓ' end, v_uid, (select p.nombre from public.perfiles p where p.id = v_uid), coalesce(c, '{}'));
  exception when others then raise warning 'bitacora_cambios: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.registrar_cambio() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['partidas', 'partida_lineas', 'facturas_venta', 'factura_venta_lineas', 'recibos_venta', 'movimientos_bancarios', 'compras', 'clientes', 'proveedores', 'productos', 'producto_precios', 'cuentas', 'cuentas_bancarias'] loop
    execute format('drop trigger if exists zz_registrar_cambio on public.%I', t);
    execute format('create trigger zz_registrar_cambio after %s on public.%I for each row execute function public.registrar_cambio()', case when t in ('partida_lineas', 'producto_precios') then 'insert or update or delete' else 'update or delete' end, t);
  end loop;
end $$;

-- Revisión contable interna: cada prueba devuelve cuántos casos hay y hasta 300 para revisarlos.
create or replace function public.auditoria_revision(p_localidad bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; r jsonb := '[]'; a integer := extract(year from p_desde) * 12 + extract(month from p_desde); z integer := extract(year from p_hasta) * 12 + extract(month from p_hasta); q jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.gestion_ve(v_org, array['contabilidad']) then raise exception 'Este reporte necesita permiso de Contabilidad en la empresa.' using errcode = '42501'; end if;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, p.descripcion d, abs(p.total_debe - p.total_haber) v from public.partidas p where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and p.total_debe <> p.total_haber)
  select jsonb_build_object('k', 'descuadre', 'g', 'Partidas', 't', 'Partidas descuadradas', 'x', 'El debe y el haber no son iguales', 'nivel', 3, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, p.descripcion d, p.total_debe v from public.partidas p where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and not p.aprobada)
  select jsonb_build_object('k', 'sin_aprobar', 'g', 'Partidas', 't', 'Partidas sin aprobar', 'x', 'Vigentes que nadie ha aprobado', 'nivel', 2, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, p.aprobada_por || ' · ' || p.descripcion d, p.total_debe v from public.partidas p where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and p.aprobada and p.origen = 'MANUAL' and p.creado_por is not null and upper(btrim(p.usuario)) = upper(btrim(p.aprobada_por)))
  select jsonb_build_object('k', 'misma_persona', 'g', 'Partidas', 't', 'Registradas y aprobadas por la misma persona', 'x', 'Falta separación de funciones', 'nivel', 2, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.creado_en::date fecha, p.descripcion d, p.total_debe v from public.partidas p where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and p.creado_por is not null and p.creado_en > (make_date(p.anio, p.mes, 1) + interval '1 month 15 days'))
  select jsonb_build_object('k', 'tardias', 'g', 'Partidas', 't', 'Registradas más de 15 días después de su mes', 'x', 'La fecha es la de registro', 'nivel', 2, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with s as (select p.anio, p.mes, p.numero, lag(p.numero) over (partition by p.anio, p.mes order by p.numero) ant from public.partidas p where p.localidad_id = p_localidad and p.anio * 12 + p.mes between a and z),
    b as (select null::bigint id, s.mes || '-' || (coalesce(ant, 0) + 1) || case when numero - coalesce(ant, 0) > 2 then ' a ' || (numero - 1) else '' end || '/' || anio doc, make_date(anio, mes, 1) fecha, (numero - coalesce(ant, 0) - 1) || ' número(s) sin partida' d, null::numeric v from s where numero - coalesce(ant, 0) > 1)
  select jsonb_build_object('k', 'saltos', 'g', 'Partidas', 't', 'Saltos en la numeración', 'x', 'Números que no existen, ni como anulados', 'nivel', 2, 'tipo', '', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by fecha limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, k.codigo || ' · ' || k.nombre d, l.debe + l.haber v from public.partidas p join public.partida_lineas l on l.partida_id = p.id join public.cuentas k on k.id = l.cuenta_id where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and k.integra)
  select jsonb_build_object('k', 'mayor', 'g', 'Partidas', 't', 'Movimientos en cuentas que agrupan', 'x', 'Deben registrarse en la cuenta de detalle', 'nivel', 3, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, k.codigo || ' · ' || k.nombre d, l.debe + l.haber v from public.partidas p join public.partida_lineas l on l.partida_id = p.id join public.cuentas k on k.id = l.cuenta_id where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and k.aplica_centro_costo and l.centro_id is null)
  select jsonb_build_object('k', 'sin_centro', 'g', 'Partidas', 't', 'Líneas sin centro de costo', 'x', 'Cuentas que sí lo piden', 'nivel', 1, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select p.id, p.mes || '-' || p.numero || '/' || p.anio doc, p.fecha::date fecha, p.descripcion d, p.total_debe v from public.partidas p where p.localidad_id = p_localidad and p.estado = 'VIGENTE' and p.anio * 12 + p.mes between a and z and p.origen = 'MANUAL' and p.total_debe >= 10000 and mod(p.total_debe, 10000) = 0)
  select jsonb_build_object('k', 'redondos', 'g', 'Partidas', 't', 'Partidas manuales con monto redondo', 'x', 'Múltiplos de Q 10,000: conviene ver su soporte', 'nivel', 1, 'tipo', 'partida', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with c as (select c.id, btrim(coalesce(c.serie, '') || ' ' || c.documento) doc, c.fecha_documento fecha, c.proveedor_nombre d, c.valor_total v, count(*) over (partition by coalesce(nullif(regexp_replace(upper(c.nit), '[^0-9A-Z]', '', 'g'), 'CF'), upper(c.proveedor_nombre)), c.fecha_documento, c.valor_total) n
      from public.compras c where c.localidad_id = p_localidad and c.estado = 'ACTIVA' and c.fecha_documento between p_desde and p_hasta and c.valor_total >= 500),
    b as (select id, doc, fecha, d, v from c where n > 1)
  select jsonb_build_object('k', 'compras_dobles', 'g', 'Compras y proveedores', 't', 'Compras posiblemente duplicadas', 'x', 'Mismo proveedor, fecha y valor desde Q 500', 'nivel', 3, 'tipo', 'compra', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc, d, fecha limit 300) y), '[]')) into q from b; r := r || q;

  with s as (select p.id, p.codigo::text doc, null::date fecha, p.nit || ' · ' || p.nombre_comercial d, null::numeric v, count(*) over (partition by regexp_replace(upper(p.nit), '[^0-9A-Z]', '', 'g')) n, regexp_replace(upper(p.nit), '[^0-9A-Z]', '', 'g') k from public.proveedores p where p.localidad_id = p_localidad and p.estado = 'ACTIVO' and regexp_replace(upper(coalesce(p.nit, '')), '[^0-9A-Z]', '', 'g') not in ('', 'CF', '0')),
    b as (select id, doc, fecha, d, v from s where n > 1)
  select jsonb_build_object('k', 'proveedores_dobles', 'g', 'Compras y proveedores', 't', 'Proveedores activos con el mismo NIT', 'x', 'Reparten el saldo en dos fichas', 'nivel', 1, 'tipo', '', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by d limit 300) y), '[]')) into q from b; r := r || q;

  with m as (select m.id, m.tipo || ' ' || m.numero_documento doc, m.fecha, coalesce(m.tercero_nombre, m.descripcion) d, m.valor v, count(*) over (partition by m.cuenta_bancaria_id, m.tipo, m.numero_documento) n from public.movimientos_bancarios m where m.localidad_id = p_localidad and m.estado = 'ACTIVO' and m.fecha between p_desde and p_hasta and coalesce(btrim(m.numero_documento, ' 0'), '') <> ''),
    b as (select id, doc, fecha, d, v from m where n > 1)
  select jsonb_build_object('k', 'bancos_dobles', 'g', 'Caja y bancos', 't', 'Documentos bancarios con el número repetido', 'x', 'Misma cuenta, tipo y número', 'nivel', 2, 'tipo', 'banco', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by doc, fecha limit 300) y), '[]')) into q from b; r := r || q;

  with s as (select f.cliente_id, sum(f.saldo) saldo from public.facturas_venta f where f.localidad_id = p_localidad and f.estado <> 'ANULADA' and f.saldo > 0 and f.cliente_id is not null group by 1),
    b as (select null::bigint id, c.codigo::text doc, null::date fecha, c.nombre || ' · límite Q ' || to_char(c.monto_credito, 'FM999,999,999,990.00') d, s.saldo v from s join public.clientes c on c.id = s.cliente_id where c.monto_credito > 0 and s.saldo > c.monto_credito)
  select jsonb_build_object('k', 'credito', 'g', 'Ventas e inventario', 't', 'Clientes sobre su límite de crédito', 'x', 'El valor es su saldo de hoy', 'nivel', 2, 'tipo', '', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v desc limit 300) y), '[]')) into q from b; r := r || q;

  with b as (select null::bigint id, coalesce(p.codigo_producto, p.codigo::text) doc, null::date fecha, p.nombre || ' · ' || coalesce(g.nombre, '') d, e.existencia v from public.existencias e join public.productos p on p.id = e.producto_id left join public.bodegas g on g.id = e.bodega_id where e.localidad_id = p_localidad and e.existencia < 0)
  select jsonb_build_object('k', 'negativos', 'g', 'Ventas e inventario', 't', 'Productos con existencia negativa', 'x', 'El valor es la existencia de hoy', 'nivel', 3, 'tipo', '', 'n', count(*), 'casos', coalesce((select jsonb_agg(y) from (select * from b order by v limit 300) y), '[]')) into q from b; r := r || q;
  return r;
end $$;
revoke all on function public.auditoria_revision(bigint, date, date) from public, anon;
grant execute on function public.auditoria_revision(bigint, date, date) to authenticated;

-- ===== 2) Consolidación =====
create table if not exists public.consolidacion_eliminaciones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  descripcion text not null check (btrim(descripcion) <> ''),
  cuenta_debe text not null, cuenta_haber text not null, valor numeric(18, 2) not null check (valor > 0),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check (cuenta_debe <> cuenta_haber)
);
create index if not exists consolidacion_eliminaciones_idx on public.consolidacion_eliminaciones (organizacion_id, anio, mes);
drop trigger if exists consolidacion_eliminaciones_auditar on public.consolidacion_eliminaciones;
create trigger consolidacion_eliminaciones_auditar before insert or update on public.consolidacion_eliminaciones for each row execute function public.auditar();
alter table public.consolidacion_eliminaciones enable row level security;
revoke all on public.consolidacion_eliminaciones from anon;
grant select, insert, delete on public.consolidacion_eliminaciones to authenticated;
drop policy if exists "consolidacion_eliminaciones: leer" on public.consolidacion_eliminaciones;
create policy "consolidacion_eliminaciones: leer" on public.consolidacion_eliminaciones for select to authenticated using (public.gestion_ve(organizacion_id, array['contabilidad']));
drop policy if exists "consolidacion_eliminaciones: crear" on public.consolidacion_eliminaciones;
create policy "consolidacion_eliminaciones: crear" on public.consolidacion_eliminaciones for insert to authenticated with check (public.gestion_ve(organizacion_id, array['contabilidad'], true));
drop policy if exists "consolidacion_eliminaciones: quitar" on public.consolidacion_eliminaciones;
create policy "consolidacion_eliminaciones: quitar" on public.consolidacion_eliminaciones for delete to authenticated using (public.gestion_ve(organizacion_id, array['contabilidad'], true));

-- Saldo por empresa y cuenta de detalle hasta un mes: a = acumulado (balance), e = del ejercicio (resultados, sin la partida de cierre).
create or replace function public.consolidacion_saldos(p_org bigint, p_anio integer, p_mes integer) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v jsonb;
begin
  if not public.gestion_ve(p_org, array['contabilidad']) then raise exception 'Este reporte necesita permiso de Contabilidad en la organización.' using errcode = '42501'; end if;
  with recursive ps as materialized (
    select p.id, p.localidad_id, p.anio, p.cierre_ejercicio, t.siglas from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id
    where p.organizacion_id = p_org and p.estado = 'VIGENTE' and p.anio * 12 + p.mes <= p_anio * 12 + p_mes and coalesce(p.cierre_ejercicio, '') not in ('PCE', 'PA')
  ), s as (
    select ps.localidad_id l, l.cuenta_id c, sum(l.debe - l.haber) a, sum(l.debe - l.haber) filter (where ps.anio = p_anio) e, sum(l.debe - l.haber) filter (where ps.anio = p_anio and coalesce(ps.siglas, '') <> 'PCR' and coalesce(ps.cierre_ejercicio, '') <> 'DIST') r
    from ps join public.partida_lineas l on l.partida_id = ps.id group by 1, 2
  ), k as (
    -- Las cuentas con saldo, las de los pares entre compañías y las que las agrupan.
    select k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, k.tipo_cuenta_id from public.cuentas k where k.id in (select c from s)
    union
    select k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, k.tipo_cuenta_id from public.cuentas_intercompania i join public.catalogos_cuentas c on c.localidad_id in (i.localidad_a_id, i.localidad_b_id) and c.activo join public.cuentas k on k.catalogo_id = c.id and k.codigo in (i.cuenta_a, i.cuenta_b) where i.organizacion_id = p_org and i.activo
    union
    select m.id, m.codigo, m.nombre, m.cuenta_mayor_id, m.nivel, m.tipo_cuenta_id from k join public.cuentas m on m.id = k.cuenta_mayor_id
  )
  select jsonb_build_object(
    'saldos', (select coalesce(jsonb_agg(jsonb_build_array(s.l, s.c, round(s.a, 2), round(coalesce(s.e, 0), 2), round(coalesce(s.r, 0), 2))), '[]') from s where s.a <> 0 or s.e <> 0 or s.r <> 0),
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_array(k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, k.tipo_cuenta_id)), '[]') from k),
    'tipos', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'codigo', t.codigo, 'descripcion', t.descripcion, 'tipo_operacion', t.tipo_operacion, 'reporte_financiero', t.reporte_financiero)), '[]') from public.tipos_cuenta t where t.id in (select tipo_cuenta_id from k)),
    'pares', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'descripcion', i.descripcion, 'la', i.localidad_a_id, 'ca', i.cuenta_a, 'lb', i.localidad_b_id, 'cb', i.cuenta_b)), '[]') from public.cuentas_intercompania i where i.organizacion_id = p_org and i.activo)
  ) into v;
  return v;
end $$;
revoke all on function public.consolidacion_saldos(bigint, integer, integer) from public, anon;
grant execute on function public.consolidacion_saldos(bigint, integer, integer) to authenticated;

-- ===== 3) Cotizaciones =====
create table if not exists public.cotizaciones_venta (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  numero integer not null, fecha date not null, vence date not null,
  cliente_id bigint references public.clientes (id), cliente_codigo text, nombre text not null check (btrim(nombre) <> ''), nit text, contacto text, telefono text, correo text, direccion text,
  vendedor_id bigint references public.vendedores (id),
  estado text not null default 'BORRADOR' check (estado in ('BORRADOR', 'ENVIADA', 'ACEPTADA', 'RECHAZADA', 'CONVERTIDA', 'ANULADA')),
  condiciones text, observaciones text, motivo text, total numeric(18, 2) not null default 0,
  venta_id bigint references public.ventas_inteligentes (id) on delete set null,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero), check (vence >= fecha)
);
create table if not exists public.cotizacion_venta_lineas (
  id bigint generated always as identity primary key,
  cotizacion_id bigint not null references public.cotizaciones_venta (id) on delete cascade,
  linea integer not null, producto_id bigint references public.productos (id), producto_codigo text, descripcion text not null check (btrim(descripcion) <> ''),
  cantidad numeric(18, 4) not null check (cantidad > 0), precio numeric(18, 4) not null default 0 check (precio >= 0), descuento_pct numeric(7, 4) not null default 0 check (descuento_pct between 0 and 100),
  total numeric(18, 2) generated always as (round(cantidad * precio * (1 - descuento_pct / 100), 2)) stored,
  unique (cotizacion_id, linea)
);
create index if not exists cotizaciones_venta_loc_idx on public.cotizaciones_venta (localidad_id, fecha desc);
drop trigger if exists cotizaciones_venta_auditar on public.cotizaciones_venta;
create trigger cotizaciones_venta_auditar before insert or update on public.cotizaciones_venta for each row execute function public.auditar();
alter table public.cotizaciones_venta enable row level security;
alter table public.cotizacion_venta_lineas enable row level security;
revoke all on public.cotizaciones_venta, public.cotizacion_venta_lineas from anon, authenticated;
grant select on public.cotizaciones_venta, public.cotizacion_venta_lineas to authenticated;
drop policy if exists "cotizaciones_venta: leer" on public.cotizaciones_venta;
create policy "cotizaciones_venta: leer" on public.cotizaciones_venta for select to authenticated using (public.gestion_ve(organizacion_id, array['facturacion']));
drop policy if exists "cotizacion_venta_lineas: leer" on public.cotizacion_venta_lineas;
create policy "cotizacion_venta_lineas: leer" on public.cotizacion_venta_lineas for select to authenticated using (exists (select 1 from public.cotizaciones_venta c where c.id = cotizacion_id));

-- Guarda encabezado y líneas juntos. Solo se modifica en borrador o enviada.
create or replace function public.cotizacion_guardar(p jsonb) returns bigint
language plpgsql security definer set search_path to '' as $$
declare v_id bigint := (p ->> 'id')::bigint; v_loc bigint := (p ->> 'localidad_id')::bigint; v_org bigint; v_num integer; c public.cotizaciones_venta;
begin
  if v_id is not null then
    select * into c from public.cotizaciones_venta where id = v_id for update;
    if c.id is null then raise exception 'La cotización no existe.'; end if;
    if c.estado not in ('BORRADOR', 'ENVIADA') then raise exception 'La cotización % está %: ya no se modifica.', c.numero, lower(c.estado); end if;
    v_loc := c.localidad_id;
  end if;
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_org is null or not public.gestion_ve(v_org, array['facturacion'], true) then raise exception 'No tienes permiso para guardar cotizaciones en esta empresa.' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p -> 'lineas', '[]')) = 0 then raise exception 'Agrega al menos un producto o servicio.'; end if;
  if (p ->> 'cliente_id') is not null and not exists (select 1 from public.clientes x where x.id = (p ->> 'cliente_id')::bigint and x.localidad_id = v_loc) then raise exception 'El cliente no es de esta empresa.'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lineas') l where (l ->> 'producto_id') is not null and not exists (select 1 from public.productos x where x.id = (l ->> 'producto_id')::bigint and x.localidad_id = v_loc)) then raise exception 'Hay un producto que no es de esta empresa.'; end if;
  if v_id is null then
    perform pg_advisory_xact_lock(hashtext('cotizaciones_venta'), v_loc::integer);
    select coalesce(max(numero), 0) + 1 into v_num from public.cotizaciones_venta where localidad_id = v_loc;
    insert into public.cotizaciones_venta (organizacion_id, localidad_id, numero, fecha, vence, nombre) values (v_org, v_loc, v_num, (p ->> 'fecha')::date, (p ->> 'vence')::date, p ->> 'nombre') returning id into v_id;
  end if;
  update public.cotizaciones_venta set fecha = (p ->> 'fecha')::date, vence = (p ->> 'vence')::date, cliente_id = (p ->> 'cliente_id')::bigint, cliente_codigo = p ->> 'cliente_codigo', nombre = btrim(p ->> 'nombre'), nit = nullif(btrim(p ->> 'nit'), ''),
    contacto = nullif(btrim(p ->> 'contacto'), ''), telefono = nullif(btrim(p ->> 'telefono'), ''), correo = nullif(btrim(p ->> 'correo'), ''), direccion = nullif(btrim(p ->> 'direccion'), ''), vendedor_id = (p ->> 'vendedor_id')::bigint,
    condiciones = nullif(btrim(p ->> 'condiciones'), ''), observaciones = nullif(btrim(p ->> 'observaciones'), '') where id = v_id;
  delete from public.cotizacion_venta_lineas where cotizacion_id = v_id;
  insert into public.cotizacion_venta_lineas (cotizacion_id, linea, producto_id, producto_codigo, descripcion, cantidad, precio, descuento_pct)
  select v_id, o, (l ->> 'producto_id')::bigint, l ->> 'producto_codigo', btrim(l ->> 'descripcion'), (l ->> 'cantidad')::numeric, coalesce((l ->> 'precio')::numeric, 0), coalesce((l ->> 'descuento_pct')::numeric, 0) from jsonb_array_elements(p -> 'lineas') with ordinality x (l, o);
  update public.cotizaciones_venta set total = (select coalesce(sum(l.total), 0) from public.cotizacion_venta_lineas l where l.cotizacion_id = v_id) where id = v_id;
  return v_id;
end $$;

create or replace function public.cotizacion_estado(p_id bigint, p_estado text, p_motivo text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare c public.cotizaciones_venta;
begin
  select * into c from public.cotizaciones_venta where id = p_id for update;
  if c.id is null or not public.gestion_ve(c.organizacion_id, array['facturacion'], true) then raise exception 'No tienes permiso para cambiar esta cotización.' using errcode = '42501'; end if;
  if c.estado in ('CONVERTIDA', 'ANULADA') then raise exception 'La cotización % está %: no cambia de estado.', c.numero, lower(c.estado); end if;
  if p_estado not in ('ENVIADA', 'ACEPTADA', 'RECHAZADA', 'ANULADA', 'BORRADOR') then raise exception 'Estado no válido.'; end if;
  if p_estado in ('RECHAZADA', 'ANULADA') and coalesce(btrim(p_motivo), '') = '' then raise exception 'Escribe el motivo.'; end if;
  update public.cotizaciones_venta set estado = p_estado, motivo = nullif(btrim(p_motivo), '') where id = p_id;
end $$;

-- Pasa la cotización a Ventas Inteligentes como venta generada; de ahí sigue a la factura.
create or replace function public.cotizacion_convertir(p_id bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.cotizaciones_venta; v_id bigint; v_num integer; v_total numeric;
begin
  select * into c from public.cotizaciones_venta where id = p_id for update;
  if c.id is null or not public.gestion_ve(c.organizacion_id, array['facturacion'], true) then raise exception 'No tienes permiso para convertir esta cotización.' using errcode = '42501'; end if;
  if c.estado not in ('ACEPTADA', 'ENVIADA') then raise exception 'La cotización % está %: primero debe estar enviada o aceptada.', c.numero, lower(c.estado); end if;
  if c.cliente_id is null then raise exception 'Elige el cliente del catálogo antes de convertirla en venta.'; end if;
  if exists (select 1 from public.cotizacion_venta_lineas where cotizacion_id = p_id and producto_id is null) then raise exception 'Hay líneas sin producto del catálogo: elígelo antes de convertirla en venta.'; end if;
  insert into public.ventas_inteligentes (organizacion_id, localidad_id, numero, fecha, cliente_id, cliente_codigo, nombre, nit, vendedor_id, estado, total, origen, observaciones)
  values (c.organizacion_id, c.localidad_id, 0, (now() at time zone 'America/Guatemala')::date, c.cliente_id, c.cliente_codigo, c.nombre, c.nit, c.vendedor_id, 'GENERADA', c.total, 'PANTALLA', 'Cotización ' || c.numero) returning id, numero into v_id, v_num;
  insert into public.venta_inteligente_lineas (venta_id, linea, producto_id, producto_codigo, descripcion, cantidad, precio)
  select v_id, l.linea, l.producto_id, l.producto_codigo, l.descripcion, l.cantidad, round(l.precio * (1 - l.descuento_pct / 100), 4) from public.cotizacion_venta_lineas l where l.cotizacion_id = p_id;
  select coalesce(sum(total), 0) into v_total from public.venta_inteligente_lineas where venta_id = v_id;
  update public.ventas_inteligentes set total = v_total where id = v_id;
  update public.cotizaciones_venta set estado = 'CONVERTIDA', venta_id = v_id where id = p_id;
  return jsonb_build_object('venta_id', v_id, 'numero', v_num);
end $$;

-- Pedidos pendientes: lo pedido en ventas generadas o confirmadas contra la existencia y lo que ya viene en órdenes de compra.
create or replace function public.pedidos_pendientes(p_localidad bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.gestion_ve(v_org, array['facturacion']) then raise exception 'Este reporte necesita permiso de Facturación en la empresa.' using errcode = '42501'; end if;
  with l as (select l.producto_id, l.cantidad, v.numero, v.fecha, v.nombre, v.estado from public.venta_inteligente_lineas l join public.ventas_inteligentes v on v.id = l.venta_id where v.localidad_id = p_localidad and v.estado in ('GENERADA', 'CONFIRMADA', 'FACTURA PRELIMINAR') and l.producto_id is not null),
    e as (select producto_id, sum(existencia) x from public.existencias where localidad_id = p_localidad group by 1)
  select coalesce(jsonb_agg(z order by z.falta desc, z.nombre), '[]') into v from (
    select l.producto_id, coalesce(p.codigo_producto, p.codigo::text) codigo, p.nombre, sum(l.cantidad) pedido, coalesce(max(e.x), 0) existencia, greatest(sum(l.cantidad) - greatest(coalesce(max(e.x), 0), 0), 0) falta, min(l.fecha) desde,
      jsonb_agg(jsonb_build_array(l.numero, l.fecha, l.nombre, l.cantidad, l.estado) order by l.fecha, l.numero) pedidos
    from l join public.productos p on p.id = l.producto_id left join e on e.producto_id = l.producto_id group by 1, 2, 3) z;
  return v;
end $$;
revoke all on function public.cotizacion_guardar(jsonb), public.cotizacion_estado(bigint, text, text), public.cotizacion_convertir(bigint), public.pedidos_pendientes(bigint) from public, anon;
grant execute on function public.cotizacion_guardar(jsonb), public.cotizacion_estado(bigint, text, text), public.cotizacion_convertir(bigint), public.pedidos_pendientes(bigint) to authenticated;

-- ===== 4) Proyectos =====
create table if not exists public.proyectos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  codigo text not null check (btrim(codigo) <> ''), nombre text not null check (btrim(nombre) <> ''), cliente text, responsable text,
  estado text not null default 'ACTIVO' check (estado in ('PROPUESTA', 'ACTIVO', 'SUSPENDIDO', 'TERMINADO', 'ANULADO')),
  inicio date, fin date, contrato numeric(18, 2) not null default 0 check (contrato >= 0), retencion_pct numeric(7, 4) not null default 0 check (retencion_pct between 0 and 100), observaciones text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo), check (fin is null or inicio is null or fin >= inicio)
);
create table if not exists public.proyecto_fases (
  id bigint generated always as identity primary key, proyecto_id bigint not null references public.proyectos (id),
  codigo text not null check (btrim(codigo) <> ''), nombre text not null check (btrim(nombre) <> ''),
  mano numeric(18, 2) not null default 0 check (mano >= 0), materiales numeric(18, 2) not null default 0 check (materiales >= 0), subcontratos numeric(18, 2) not null default 0 check (subcontratos >= 0), otros numeric(18, 2) not null default 0 check (otros >= 0),
  avance numeric(7, 4) not null default 0 check (avance between 0 and 100),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (proyecto_id, codigo)
);
create table if not exists public.proyecto_movimientos (
  id bigint generated always as identity primary key, proyecto_id bigint not null references public.proyectos (id), fase_id bigint references public.proyecto_fases (id),
  tipo text not null check (tipo in ('COSTO', 'COMPROMISO', 'CAMBIO', 'COBRO', 'LIBERACIÓN')),
  rubro text check (rubro in ('MANO', 'MATERIALES', 'SUBCONTRATOS', 'OTROS')),
  fecha date not null, descripcion text not null check (btrim(descripcion) <> ''), documento text, compra_id bigint references public.compras (id), factura_id bigint references public.facturas_venta (id),
  valor numeric(18, 2) not null, costo numeric(18, 2) not null default 0, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check (tipo not in ('COSTO', 'COMPROMISO') or (rubro is not null and fase_id is not null)), check (tipo = 'CAMBIO' or valor <> 0)
);
create table if not exists public.proyecto_subcontratistas (
  id bigint generated always as identity primary key, proyecto_id bigint not null references public.proyectos (id), nombre text not null check (btrim(nombre) <> ''), nit text, trabajo text,
  contrato numeric(18, 2) not null default 0 check (contrato >= 0), aseguradora text, poliza text, vence date,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists proyecto_movimientos_idx on public.proyecto_movimientos (proyecto_id, fecha);
create unique index if not exists proyecto_movimientos_compra_uk on public.proyecto_movimientos (proyecto_id, compra_id, fase_id, rubro) where compra_id is not null and estado = 'VIGENTE';

-- El movimiento y la fase son del mismo proyecto; la compra o factura, de la misma empresa.
create or replace function public.preparar_proyecto_movimiento() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_loc bigint;
begin
  select localidad_id into v_loc from public.proyectos where id = new.proyecto_id;
  if new.fase_id is not null and not exists (select 1 from public.proyecto_fases f where f.id = new.fase_id and f.proyecto_id = new.proyecto_id) then raise exception 'La fase no es de este proyecto.'; end if;
  if new.compra_id is not null and not exists (select 1 from public.compras c where c.id = new.compra_id and c.localidad_id = v_loc) then raise exception 'La compra no es de esta empresa.'; end if;
  if new.factura_id is not null and not exists (select 1 from public.facturas_venta f where f.id = new.factura_id and f.localidad_id = v_loc) then raise exception 'La factura no es de esta empresa.'; end if;
  return new;
end $$;
revoke all on function public.preparar_proyecto_movimiento() from public, anon, authenticated;
drop trigger if exists proyecto_movimientos_preparar on public.proyecto_movimientos;
create trigger proyecto_movimientos_preparar before insert or update on public.proyecto_movimientos for each row execute function public.preparar_proyecto_movimiento();

do $$ declare t text; begin
  foreach t in array array['proyectos', 'proyecto_fases', 'proyecto_movimientos', 'proyecto_subcontratistas'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('drop policy if exists %I on public.%I', t || ': crear', t);
    execute format('drop policy if exists %I on public.%I', t || ': modificar', t);
    if t = 'proyectos' then
      execute 'create policy "proyectos: leer" on public.proyectos for select to authenticated using (public.gestion_ve(organizacion_id, array[''contabilidad'']))';
      execute 'create policy "proyectos: crear" on public.proyectos for insert to authenticated with check (public.gestion_ve(organizacion_id, array[''contabilidad''], true) and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = proyectos.organizacion_id))';
      execute 'create policy "proyectos: modificar" on public.proyectos for update to authenticated using (public.gestion_ve(organizacion_id, array[''contabilidad''], true)) with check (public.gestion_ve(organizacion_id, array[''contabilidad''], true) and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = proyectos.organizacion_id))';
    else
      execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.proyectos p where p.id = proyecto_id))', t || ': leer', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.proyectos p where p.id = proyecto_id and public.gestion_ve(p.organizacion_id, array[''contabilidad''], true)))', t || ': crear', t);
      execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.proyectos p where p.id = proyecto_id and public.gestion_ve(p.organizacion_id, array[''contabilidad''], true))) with check (exists (select 1 from public.proyectos p where p.id = proyecto_id and public.gestion_ve(p.organizacion_id, array[''contabilidad''], true)))', t || ': modificar', t);
    end if;
  end loop;
end $$;

-- ===== 5) Simulador de flujo =====
create or replace function public.flujo_compromisos(p_localidad bigint, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.gestion_ve(v_org, array['presupuesto-flujo', 'contabilidad']) then raise exception 'Este reporte necesita permiso de Presupuesto y flujo en la empresa.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'bancos', (select coalesce(jsonb_agg(jsonb_build_object('cuenta', c.numero, 'nombre', c.nombre, 'banco', b.nombre, 'moneda', m.iso, 'saldo', s.x, 'cambio', case when m.iso is null or m.iso = 'GTQ' then 1 else (select t.valor_venta from public.tipos_cambio t where t.moneda_id = c.moneda_id and t.fecha <= p_fecha order by t.fecha desc limit 1) end)), '[]')
      from public.cuentas_bancarias c left join public.bancos b on b.id = c.banco_id left join public.monedas m on m.id = c.moneda_id cross join lateral (select public.saldo_cuenta_bancaria(c.id, p_fecha) x) s where c.localidad_id = p_localidad and c.activo and coalesce(s.x, 0) <> 0),
    'cobros', (select coalesce(jsonb_agg(jsonb_build_array(z.fecha, z.valor, z.n)), '[]') from (select coalesce(f.fecha_cobro, (f.fecha_emision at time zone 'America/Guatemala')::date + coalesce(f.dias_credito, 0)) fecha, round(sum(f.saldo * case when m.iso is null or m.iso = 'GTQ' then 1 else coalesce(nullif(f.tipo_cambio, 0), 1) end), 2) valor, count(*) n
      from public.facturas_venta f left join public.monedas m on m.id = f.moneda_id where f.localidad_id = p_localidad and f.estado <> 'ANULADA' and f.saldo > 0.004 group by 1) z),
    'pagos', (select coalesce(jsonb_agg(jsonb_build_array(z.fecha, z.valor, z.n)), '[]') from (select coalesce(c.fecha_vencimiento, c.fecha_documento) fecha, round(sum(c.pendiente * case when m.iso is null or m.iso = 'GTQ' then 1 else coalesce(nullif(c.tipo_cambio, 0), 1) end), 2) valor, count(*) n
      from public.compras_saldo c left join public.monedas m on m.id = c.moneda_id where c.localidad_id = p_localidad and c.estado = 'ACTIVA' and c.pendiente > 0.004 group by 1) z)
  ) into v;
  return v;
end $$;
revoke all on function public.flujo_compromisos(bigint, date) from public, anon;
grant execute on function public.flujo_compromisos(bigint, date) to authenticated;

-- ===== 6) Valuación por método =====
-- La existencia final se valúa con las entradas que quedan: PEPS toma las últimas y UEPS las primeras. Los traslados entre bodegas no son entradas.
create or replace function public.inventario_valuacion(p_localidad bigint, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.gestion_ve(v_org, array['inventarios', 'contabilidad']) then raise exception 'Este reporte necesita permiso de Inventarios en la empresa.' using errcode = '42501'; end if;
  with m as materialized (select producto_id, fecha, id, cantidad, costo_unitario, costo_promedio, origen from public.inventario_movimientos where localidad_id = p_localidad and fecha <= p_hasta),
    q as (select producto_id, sum(cantidad) q from m group by 1 having sum(cantidad) > 0),
    k as (select m.*, sum(cantidad) over (partition by producto_id order by fecha desc, id desc) hasta_fin, sum(cantidad) over (partition by producto_id order by fecha, id) desde_ini from m where cantidad > 0 and costo_unitario > 0 and origen not in ('TRASLADO', 'VENTA', 'NOTA', 'DESPACHO')),
    c as (select q.producto_id, q.q, sum(k.cantidad) ent, sum(k.cantidad * k.costo_unitario) / nullif(sum(k.cantidad), 0) prom,
        sum(greatest(least(k.cantidad, q.q - (k.hasta_fin - k.cantidad)), 0)) qf, sum(greatest(least(k.cantidad, q.q - (k.hasta_fin - k.cantidad)), 0) * k.costo_unitario) vf,
        sum(greatest(least(k.cantidad, q.q - (k.desde_ini - k.cantidad)), 0)) ql, sum(greatest(least(k.cantidad, q.q - (k.desde_ini - k.cantidad)), 0) * k.costo_unitario) vl,
        (array_agg(k.costo_unitario order by k.fecha desc, k.id desc) filter (where k.id is not null))[1] ult, count(k.id) capas, max(k.fecha) f_ult
      from q left join k on k.producto_id = q.producto_id group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'codigo', coalesce(p.codigo_producto, p.codigo::text), 'nombre', p.nombre, 'q', c.q, 'capas', c.capas, 'ultima', c.f_ult, 'faltan', c.q - coalesce(c.qf, 0),
    'prom', round(c.prom, 4), 'ult', round(c.ult, 4), 'kardex', (select round(x.costo_promedio, 4) from m x where x.producto_id = p.id and x.costo_promedio > 0 order by x.fecha desc, x.id desc limit 1),
    'peps', round(c.vf + (c.q - c.qf) * c.prom, 2), 'ueps', round(c.vl + (c.q - c.ql) * c.prom, 2)) order by p.nombre), '[]') into v
  from c join public.productos p on p.id = c.producto_id;
  return v;
end $$;
revoke all on function public.inventario_valuacion(bigint, date) from public, anon;
grant execute on function public.inventario_valuacion(bigint, date) to authenticated;

-- ===== Menú y permisos: los mismos roles que ya ven una pantalla parecida =====
with n (modulo, grupo, subgrupo, clave, nombre, igual) as (values
    (1, 'procesos', 'Revisión Preliminar', 'con-auditoria', 'Auditoría y revisión interna', 'con-revision-cierre'),
    (1, 'reportes', 'Estados financieros', 'con-consolidacion', 'Consolidación de empresas', 'estados-comparativos'),
    (1, 'registros', 'Proyectos', 'con-proyectos', 'Proyectos y costos por fase', 'partidas-contables'),
    (2, 'procesos', 'Ventas Inteligentes', 'cotizaciones-venta', 'Cotizaciones y pedidos pendientes', 'generar-ventas'),
    (11, 'procesos', 'Presupuesto', 'simulador-flujo', 'Simulador de flujo de efectivo', 'ejecucion-presupuestaria'),
    (3, 'reportes', 'Reportes de inventario', 'valuacion-metodos', 'Valuación por método', 'valuacion-de-inventario'))
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, n.grupo, n.subgrupo, n.clave, n.nombre, (select coalesce(max(orden), 0) from public.opciones_sistema) + row_number() over (order by n.clave)
from n join public.modulos_sistema m on m.codigo = n.modulo and m.modulo_mayor_id is null
where not exists (select 1 from public.opciones_sistema o where o.modulo_id = m.id and o.clave = n.clave);

with n (clave, igual) as (values ('con-auditoria', 'con-revision-cierre'), ('con-consolidacion', 'estados-comparativos'), ('con-proyectos', 'partidas-contables'), ('cotizaciones-venta', 'generar-ventas'), ('simulador-flujo', 'ejecucion-presupuestaria'), ('valuacion-metodos', 'valuacion-de-inventario'))
insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
select a.rol_id, o.id, true, a.crear, a.modificar, a.anular, a.imprimir
from n join public.opciones_sistema g on g.clave = n.igual join public.opciones_sistema o on o.clave = n.clave and o.modulo_id = g.modulo_id join public.rol_accesos a on a.opcion_id = g.id
where a.ver on conflict (rol_id, opcion_id) do nothing;

notify pgrst, 'reload schema';
select 'Script 704 aplicado: gestión contable y administrativa avanzada' as resultado;
