-- 769 · Boletas de pago: consulta por lote, documentos ya ingresados y pagos a empleados.
--   1. El renglón de una boleta puede ser el pago de un empleado: rebaja el líquido de su nómina (sueldos por pagar), no una cuenta por pagar.
--   2. Nóminas · Detalle de salarios › «Pagos»: lo pagado a cada empleado con su documento; lo de las boletas aparece solo y lo demás se adjunta a mano.
--   3. Un documento que ya se había ingresado se completa con lo que trae la nueva lectura, sin crear otra boleta ni tocar lo contabilizado.
--   Cada parte se puede ejecutar por separado y las veces que haga falta. Si se vuelve a ejecutar 694, 695, 700 o 768, ejecutar después este.

-- ---------- Parte 1: el empleado y la nómina en el renglón de la boleta ----------
alter table public.banco_boleta_lineas add column if not exists empleado_id bigint references public.nom_empleados (id);
alter table public.banco_boleta_lineas add column if not exists planilla_id bigint references public.nom_planillas (id);
create index if not exists banco_boleta_lineas_empleado on public.banco_boleta_lineas (empleado_id) where empleado_id is not null;
create index if not exists banco_boleta_lineas_planilla on public.banco_boleta_lineas (planilla_id) where planilla_id is not null;
comment on column public.banco_boleta_lineas.empleado_id is 'Empleado al que se le pagó: el renglón rebaja el líquido de la nómina planilla_id.';

-- ---------- Parte 2: pagos que no vienen de una boleta del banco ----------
create table if not exists public.nom_pagos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  planilla_id bigint not null references public.nom_planillas (id),
  empleado_id bigint not null references public.nom_empleados (id),
  fecha date not null,
  valor numeric(14, 2) not null check (valor > 0),
  forma text not null default 'TRANSFERENCIA' check (forma in ('TRANSFERENCIA', 'CHEQUE', 'DEPÓSITO', 'EFECTIVO')),
  banco text, cuenta text, documento text, observaciones text,
  documento_ruta text unique, documento_nombre text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.nom_pagos is 'Pago del líquido a un empleado que no viene de una boleta del banco (cheque, efectivo u otro), con su documento. Es el respaldo del pago: no crea movimiento de banco ni póliza.';
create index if not exists nom_pagos_planilla on public.nom_pagos (planilla_id, empleado_id);
create index if not exists nom_pagos_empleado on public.nom_pagos (empleado_id);
create index if not exists nom_pagos_localidad on public.nom_pagos (localidad_id, fecha);
create index if not exists nom_pagos_organizacion on public.nom_pagos (organizacion_id);

-- Valor en quetzales de un renglón de boleta (la cuenta puede ser en dólares).
create or replace function public.banco_boleta_linea_q(p_linea bigint) returns numeric language sql stable security definer set search_path = ''
as $$ select case when m.iso = 'GTQ' then l.monto else round(l.monto * coalesce(nullif(b.tipo_cambio, 0), (public.banco_boleta_cambio(b.localidad_id, c.moneda_id, b.fecha) ->> 'cambio')::numeric, 1), 2) end
  from public.banco_boleta_lineas l join public.banco_boletas b on b.id = l.boleta_id join public.cuentas_bancarias c on c.id = b.cuenta_bancaria_id join public.monedas m on m.id = c.moneda_id where l.id = p_linea $$;

-- Lo que falta pagarle al empleado de esa nómina, sin contar el renglón, la boleta o el pago que se está cambiando.
create or replace function public.nom_pago_saldo(p_planilla bigint, p_empleado bigint, p_linea bigint default null, p_pago bigint default null, p_boleta bigint default null) returns numeric
language sql stable security definer set search_path = ''
as $$ select coalesce((select sum(x.liquido) from public.nom_planilla_lineas x where x.planilla_id = p_planilla and x.empleado_id = p_empleado), 0)
  - coalesce((select sum(public.banco_boleta_linea_q(l.id)) from public.banco_boleta_lineas l join public.banco_boletas b on b.id = l.boleta_id where l.planilla_id = p_planilla and l.empleado_id = p_empleado and l.operada and b.estado = 'REGISTRADA' and l.id is distinct from p_linea and b.id is distinct from p_boleta), 0)
  - coalesce((select sum(g.valor) from public.nom_pagos g where g.planilla_id = p_planilla and g.empleado_id = p_empleado and g.id is distinct from p_pago), 0) $$;

-- Cuenta de sueldos por pagar de la nómina: la de su póliza o la que indica su transacción.
create or replace function public.nom_planilla_cuenta(p_planilla bigint) returns bigint language plpgsql stable security definer set search_path = ''
as $$
declare v bigint;
begin
  select l.cuenta_id into v from public.partida_lineas l join public.nom_planillas n on n.partida_id = l.partida_id where n.id = p_planilla and l.concepto like 'SUELDOS POR PAGAR%' and l.haber > 0 order by l.linea limit 1;
  if v is null then
    begin select x.cuenta_id into v from public.nom_lineas_poliza(p_planilla, false) x where x.concepto like 'SUELDOS POR PAGAR%' limit 1; exception when others then v := null; end;
  end if;
  return v;
end $$;

create or replace function public.nom_planilla_titulo(n public.nom_planillas) returns text language sql immutable set search_path = ''
as $$ select case when n.tipo = 'ORDINARIA' then 'NÓMINA ' else n.tipo || ' · NÓMINA ' end || n.numero || ' · ' || lpad(n.mes::text, 2, '0') || '/' || n.anio || case when n.quincena > 0 then ' Q' || n.quincena else '' end $$;

create or replace function public.nom_pago_revisar() returns trigger language plpgsql security definer set search_path = ''
as $$
declare n public.nom_planillas; v numeric;
begin
  select * into n from public.nom_planillas where id = new.planilla_id;
  if n.id is null then raise exception 'La nómina del pago no existe.'; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Los pagos se registran cuando la nómina está aprobada o pagada.'; end if;
  if n.pago_movimiento_id is not null then raise exception 'La nómina % ya se pagó completa desde Bancos.', n.numero; end if;
  if not exists (select 1 from public.nom_planilla_lineas x where x.planilla_id = n.id and x.empleado_id = new.empleado_id) then raise exception 'El empleado no está en esta nómina.'; end if;
  perform pg_advisory_xact_lock(769, n.id::integer);
  v := public.nom_pago_saldo(n.id, new.empleado_id, null, new.id);
  if new.valor > v + 0.005 then raise exception 'El pago (%) pasa de lo que falta pagarle de la nómina % (%).', to_char(new.valor, 'FM999,999,990.00'), n.numero, to_char(greatest(v, 0), 'FM999,999,990.00'); end if;
  new.organizacion_id := n.organizacion_id; new.localidad_id := n.localidad_id;
  new.banco := nullif(trim(new.banco), ''); new.cuenta := nullif(trim(new.cuenta), ''); new.documento := nullif(trim(new.documento), ''); new.observaciones := nullif(trim(new.observaciones), '');
  if new.documento_ruta is not null and new.documento_ruta not like n.organizacion_id || '/' || n.localidad_id || '/pagos/%' then raise exception 'La ruta del archivo no corresponde a la empresa de la nómina.'; end if;
  return new;
end $$;
drop trigger if exists nom_pagos_revisar on public.nom_pagos;
create trigger nom_pagos_revisar before insert or update on public.nom_pagos for each row execute function public.nom_pago_revisar();
drop trigger if exists nom_pagos_auditar on public.nom_pagos;
create trigger nom_pagos_auditar before insert or update on public.nom_pagos for each row execute function public.auditar();

alter table public.nom_pagos enable row level security;
revoke all on public.nom_pagos from anon, authenticated;
grant select, insert, update, delete on public.nom_pagos to authenticated;
drop policy if exists "nom_pagos: leer" on public.nom_pagos;
create policy "nom_pagos: leer" on public.nom_pagos for select to authenticated using ((select public.usuario_activo()));
drop policy if exists "nom_pagos: crear" on public.nom_pagos;
create policy "nom_pagos: crear" on public.nom_pagos for insert to authenticated with check ((select public.puede_editar_catalogos()));
drop policy if exists "nom_pagos: modificar" on public.nom_pagos;
create policy "nom_pagos: modificar" on public.nom_pagos for update to authenticated using ((select public.puede_editar_catalogos())) with check ((select public.puede_editar_catalogos()));
drop policy if exists "nom_pagos: quitar" on public.nom_pagos;
create policy "nom_pagos: quitar" on public.nom_pagos for delete to authenticated using ((select public.puede_editar_catalogos()));
drop policy if exists "nom_pagos: solo de la propia organizacion" on public.nom_pagos;
create policy "nom_pagos: solo de la propia organizacion" on public.nom_pagos as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones()))) with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- ---------- Parte 3: todos los pagos de una nómina, por empleado ----------
--   Las boletas se leen en vivo: al reversarlas, anularlas o eliminarlas, su pago deja de contar.
create or replace view public.nom_pagos_vista with (security_invoker = true) as
  select 'B' || l.id clave, 'BOLETA'::text origen, null::bigint pago_id, b.id boleta_id, b.numero boleta_numero, b.organizacion_id, b.localidad_id, l.planilla_id, l.empleado_id, b.fecha,
    case when m.iso = 'GTQ' then l.monto else round(l.monto * coalesce(nullif(b.tipo_cambio, 0), 1), 2) end valor, 'TRANSFERENCIA'::text forma,
    k.nombre banco_origen, c.numero cuenta_origen, l.cuenta cuenta_destino, b.lote documento, l.descripcion detalle, b.observaciones, b.movimiento_id, v.folio nota_folio, p.id partida_id, p.mes || '-' || p.numero partida,
    case when v.id is null then 'POR APLICAR' else 'APLICADO' end estado, b.ruta, b.archivo, b.tipo, 'banco-boletas'::text bucket, b.usuario, b.creado_en
  from public.banco_boleta_lineas l join public.banco_boletas b on b.id = l.boleta_id and b.estado = 'REGISTRADA' join public.cuentas_bancarias c on c.id = b.cuenta_bancaria_id join public.monedas m on m.id = c.moneda_id
    left join public.bancos k on k.id = c.banco_id left join public.movimientos_bancarios v on v.id = b.movimiento_id and v.estado = 'ACTIVO' left join public.partidas p on p.id = v.partida_id
  where l.empleado_id is not null and l.operada
  union all
  select 'M' || g.id, 'MANUAL', g.id, null, null, g.organizacion_id, g.localidad_id, g.planilla_id, g.empleado_id, g.fecha, g.valor, g.forma, null, null, nullif(concat_ws(' ', g.banco, g.cuenta), ''), g.documento, null, g.observaciones, null, null, null, null,
    'REGISTRADO', g.documento_ruta, g.documento_nombre, null, 'nominas-documentos', coalesce(g.modificado_por_nombre, g.creado_por_nombre), g.creado_en from public.nom_pagos g
  union all
  select 'N' || x.id, 'NÓMINA', null, null, null, n.organizacion_id, n.localidad_id, n.id, x.empleado_id, v.fecha, x.liquido, case when v.tipo = 'CHEQUE' then 'CHEQUE' else 'TRANSFERENCIA' end, k.nombre, c.numero, null, v.numero_documento, v.descripcion, null, v.id, v.folio, p.id, p.mes || '-' || p.numero,
    'APLICADO', null, null, null, null, null, null
  from public.nom_planillas n join public.nom_planilla_lineas x on x.planilla_id = n.id and x.liquido > 0 join public.movimientos_bancarios v on v.id = n.pago_movimiento_id and v.estado = 'ACTIVO' join public.cuentas_bancarias c on c.id = v.cuenta_bancaria_id left join public.bancos k on k.id = c.banco_id left join public.partidas p on p.id = v.partida_id;
revoke all on public.nom_pagos_vista from anon, authenticated;
grant select on public.nom_pagos_vista to authenticated;

-- Empleados con nóminas por pagar, para elegirlos en la boleta. p_boleta: la que se corrige, que no cuenta como ya pagada.
create or replace function public.nom_pagos_pendientes(p_loc bigint, p_boleta bigint default null) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.banco_boleta_permiso(p_loc);
  return (select coalesce(jsonb_agg(z.j order by z.nom), '[]'::jsonb) from (
    select trim(e.nombres || ' ' || e.apellidos) nom, jsonb_build_object('id', e.id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || e.apellidos), 'banco', e.banco, 'cuenta', e.cuenta_bancaria, 'planillas', s.ps) j
    from (select q.empleado_id, jsonb_agg(jsonb_build_object('id', q.id, 'titulo', q.titulo, 'fecha_pago', q.fecha_pago, 'liquido', q.liquido, 'saldo', q.saldo, 'cuenta_id', q.cta) order by q.anio desc, q.mes desc, q.quincena desc, q.id desc) ps
      from (select n.id, n.anio, n.mes, n.quincena, n.fecha_pago, n.titulo, n.cta, x.empleado_id, sum(x.liquido) liquido, public.nom_pago_saldo(n.id, x.empleado_id, null, null, p_boleta) saldo
        from (select w.id, w.anio, w.mes, w.quincena, w.fecha_pago, public.nom_planilla_titulo(w) titulo, public.nom_planilla_cuenta(w.id) cta from public.nom_planillas w where w.localidad_id = p_loc and w.estado in ('APROBADA', 'PAGADA') and w.pago_movimiento_id is null order by w.anio desc, w.mes desc, w.quincena desc, w.id desc limit 12) n
          join public.nom_planilla_lineas x on x.planilla_id = n.id and x.liquido > 0
        group by n.id, n.anio, n.mes, n.quincena, n.fecha_pago, n.titulo, n.cta, x.empleado_id) q where q.saldo > 0 group by q.empleado_id) s join public.nom_empleados e on e.id = s.empleado_id) z);
end $$;

-- Con pagos registrados por empleado, la nómina no se anula ni se vuelve a pagar completa desde Bancos.
create or replace function public.nom_pagos_protege() returns trigger language plpgsql security definer set search_path = ''
as $$
declare v text;
begin
  select string_agg(distinct t, ', ') into v from (select 'boleta ' || b.numero t from public.banco_boleta_lineas l join public.banco_boletas b on b.id = l.boleta_id where l.planilla_id = old.id and b.estado = 'REGISTRADA'
    union all select 'pago a mano del ' || to_char(g.fecha, 'DD/MM/YYYY') from public.nom_pagos g where g.planilla_id = old.id) z;
  if v is not null then raise exception 'La nómina % ya tiene pagos por empleado (%): quítalos primero para %.', old.numero, v, case when new.estado = 'ANULADA' then 'anularla' else 'pagarla completa' end; end if;
  return new;
end $$;
drop trigger if exists nom_planillas_z_pagos on public.nom_planillas;
create trigger nom_planillas_z_pagos before update on public.nom_planillas for each row
  when ((new.estado = 'ANULADA' and old.estado <> 'ANULADA') or (new.pago_movimiento_id is not null and old.pago_movimiento_id is null)) execute function public.nom_pagos_protege();

-- ---------- Parte 4: guardar y restaurar boletas con pagos a empleados ----------
--   p_estricto = false (al restaurar): conserva los datos sin volver a exigir que haya saldo.
create or replace function public.banco_boleta_linea_empleado(p_linea bigint, l jsonb, p_estricto boolean default true) returns void language plpgsql security definer set search_path = ''
as $$
declare e public.nom_empleados; n public.nom_planillas; b public.banco_boletas; x public.banco_boleta_lineas; v_e bigint := nullif(l ->> 'empleado_id', '')::bigint; v_n bigint := nullif(l ->> 'planilla_id', '')::bigint; v_s numeric; v_q numeric; v_cta bigint;
begin
  if v_e is null then return; end if;
  select * into x from public.banco_boleta_lineas where id = p_linea; select * into b from public.banco_boletas where id = x.boleta_id;
  select * into e from public.nom_empleados where id = v_e and localidad_id = b.localidad_id; select * into n from public.nom_planillas where id = v_n and localidad_id = b.localidad_id;
  if not p_estricto then update public.banco_boleta_lineas set empleado_id = e.id, planilla_id = n.id where id = x.id and e.id is not null and n.id is not null; return; end if;
  if e.id is null then raise exception 'El empleado de la línea % no es de la empresa.', x.linea; end if;
  if n.id is null then raise exception 'Elige la nómina que se le pagó a % %.', e.nombres, e.apellidos; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'La nómina % está %: apruébala para aplicar sus pagos.', n.numero, lower(n.estado); end if;
  if n.pago_movimiento_id is not null then raise exception 'La nómina % ya se pagó completa desde Bancos.', n.numero; end if;
  if not exists (select 1 from public.nom_planilla_lineas y where y.planilla_id = n.id and y.empleado_id = e.id) then raise exception '% % no está en la nómina %.', e.nombres, e.apellidos, n.numero; end if;
  perform pg_advisory_xact_lock(769, n.id::integer);
  v_s := public.nom_pago_saldo(n.id, e.id, x.id); v_q := public.banco_boleta_linea_q(x.id);
  if x.operada and v_q > v_s + 0.005 then raise exception 'El pago a % % (%) pasa de lo que falta pagarle de la nómina % (%).', e.nombres, e.apellidos, to_char(v_q, 'FM999,999,990.00'), n.numero, to_char(greatest(v_s, 0), 'FM999,999,990.00'); end if;
  v_cta := coalesce(x.cuenta_id, public.nom_planilla_cuenta(n.id));
  if v_cta is null then raise exception 'La nómina % no tiene cuenta de sueldos por pagar: elige la cuenta contable del pago.', n.numero; end if;
  delete from public.banco_boleta_facturas where linea_id = x.id;
  update public.banco_boleta_lineas set empleado_id = e.id, planilla_id = n.id, cuenta_id = v_cta, proveedor_id = null, nombre = coalesce(nombre, trim(e.nombres || ' ' || e.apellidos)),
    descripcion = case when descripcion is null then 'PAGO ' || public.nom_planilla_titulo(n) when descripcion like '%NÓMINA ' || n.numero || ' ·%' then descripcion else left('PAGO ' || public.nom_planilla_titulo(n) || ' · ' || descripcion, 300) end where id = x.id;
  -- Su cuenta bancaria queda en la ficha si no tenía.
  if x.cuenta is not null and length(regexp_replace(x.cuenta, '\D', '', 'g')) >= 5 then update public.nom_empleados set cuenta_bancaria = x.cuenta, banco = coalesce(banco, nullif(trim(l ->> 'banco'), '')) where id = e.id and nullif(trim(cuenta_bancaria), '') is null; end if;
end $$;

do $do$
declare v text; a text;
begin
  v := pg_get_functiondef('public.banco_boleta_guardar(jsonb)'::regprocedure);
  if v not like '%banco_boleta_linea_empleado%' then
    a := 'if nullif(trim(l ->> ''cuenta''), '''') is not null and coalesce(nullif(l ->> ''proveedor_id'', ''''), nullif(l ->> ''cuenta_id'', '''')) is not null and coalesce(l ->> ''tipo'', ''PAGO'') <> ''COMISION'' then';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_guardar: ejecuta antes el 755.'; end if;
    -- La cuenta de un empleado se reconoce por su ficha: no se guarda como cuenta de proveedor.
    execute replace(v, a, 'perform public.banco_boleta_linea_empleado(v_lid, l);
    ' || replace(a, '<> ''COMISION'' then', '<> ''COMISION'' and nullif(l ->> ''empleado_id'', '''') is null then'));
  end if;
  v := pg_get_functiondef('public.banco_boleta_restaurar(bigint,text)'::regprocedure);
  if v not like '%banco_boleta_linea_empleado%' then
    a := 'from jsonb_array_elements(coalesce(l -> ''facturas'', ''[]''::jsonb)) f;';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_restaurar: ejecuta antes el 700.'; end if;
    execute replace(v, a, a || '
    perform public.banco_boleta_linea_empleado(v_lid, l, false);');
  end if;
end $do$;

-- ---------- Parte 5: completar lo que ya estaba ingresado ----------
-- Banco del catálogo por su nombre; si no está (bancos del exterior), se agrega.
create or replace function public.banco_de_nombre(p_loc bigint, p_nombre text) returns bigint language plpgsql security definer set search_path = ''
as $$
declare v bigint; v_n text := upper(regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g'));
begin
  if length(v_n) < 3 then return null; end if;
  select id into v from public.bancos where localidad_id = p_loc and public.banco_cuenta_norm(nombre) = public.banco_cuenta_norm(v_n) order by activo desc, id limit 1;
  if v is null then
    perform pg_advisory_xact_lock(770, p_loc::integer);
    insert into public.bancos (organizacion_id, localidad_id, codigo, nombre) select l.organizacion_id, l.id, (select coalesce(max(codigo), 0) + 1 from public.bancos where localidad_id = p_loc), left(v_n, 100) from public.localidades l where l.id = p_loc returning id into v;
  end if;
  return v;
end $$;

--   p: { id, cab: {…}, lineas: [{ tipo, nombre, cuenta, identificador, descripcion, estatus, banco, cuenta_real }] }. Llena solo lo que está vacío y dice qué cambió.
create or replace function public.banco_boleta_informar(p jsonb) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare b public.banco_boletas; c jsonb := coalesce(p -> 'cab', '{}'::jsonb); x record; l public.banco_boleta_lineas; q public.proveedores; v_k text[] := '{}'; v_cta text; v_hecha boolean;
begin
  select * into b from public.banco_boletas where id = (p ->> 'id')::bigint for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado <> 'REGISTRADA' then raise exception 'La boleta del lote % está anulada.', b.lote; end if;
  v_hecha := exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO');
  if b.banco_documento is null and nullif(trim(c ->> 'banco_documento'), '') is not null and trim(c ->> 'banco_documento') <> b.lote then v_k := v_k || 'número de operación'::text; end if;
  if b.fecha_aplicacion is null and nullif(c ->> 'fecha_aplicacion', '') is not null then v_k := v_k || 'fecha y hora de aplicación'::text; end if;
  if b.usuario_creador is null and nullif(trim(c ->> 'usuario_creador'), '') is not null then v_k := v_k || 'usuario del banco'::text; end if;
  update public.banco_boletas set banco_documento = coalesce(banco_documento, nullif(nullif(trim(c ->> 'banco_documento'), ''), lote)), fecha_aplicacion = coalesce(fecha_aplicacion, nullif(c ->> 'fecha_aplicacion', '')::timestamp), fecha_creacion = coalesce(fecha_creacion, nullif(c ->> 'fecha_creacion', '')::timestamp),
    usuario_creador = coalesce(usuario_creador, nullif(trim(c ->> 'usuario_creador'), '')), empresa = coalesce(empresa, nullif(trim(c ->> 'empresa'), '')), convenio = case when convenio is null or (convenio like 'NOTA DE%' and c ->> 'convenio' like 'TRANSFERENCIA%') then coalesce(nullif(trim(c ->> 'convenio'), ''), convenio) else convenio end,
    tipo_convenio = coalesce(tipo_convenio, nullif(trim(c ->> 'tipo_convenio'), '')), cuenta_debitar = coalesce(cuenta_debitar, nullif(trim(c ->> 'cuenta_debitar'), '')), operaciones = coalesce(operaciones, nullif(c ->> 'operaciones', '')::integer) where id = b.id;
  -- Renglón con renglón, del mismo tipo y solo si son los mismos.
  for x in with d as (select e j, coalesce(e ->> 'tipo', 'PAGO') t, row_number() over (partition by coalesce(e ->> 'tipo', 'PAGO') order by o) n, count(*) over (partition by coalesce(e ->> 'tipo', 'PAGO')) k from jsonb_array_elements(coalesce(p -> 'lineas', '[]'::jsonb)) with ordinality z(e, o)),
      y as (select g.id, g.tipo t, row_number() over (partition by g.tipo order by g.linea) n, count(*) over (partition by g.tipo) k from public.banco_boleta_lineas g where g.boleta_id = b.id)
    select d.j, y.id from d join y using (t, n, k) loop
    select * into l from public.banco_boleta_lineas where id = x.id;
    if coalesce(l.nombre, 'Por identificar') = 'Por identificar' and nullif(trim(x.j ->> 'nombre'), '') is not null then v_k := v_k || 'beneficiario'::text; end if;
    if l.cuenta is null and nullif(trim(x.j ->> 'cuenta'), '') is not null then v_k := v_k || 'cuenta del beneficiario'::text; end if;
    if (l.descripcion is null or l.descripcion ~* '^nota de (d[ée]bito|cr[ée]dito)') and nullif(trim(x.j ->> 'descripcion'), '') is not null then v_k := v_k || 'detalle del pago'::text; end if;
    if l.identificador is null and nullif(trim(x.j ->> 'identificador'), '') is not null then v_k := v_k || 'número de proceso'::text; end if;
    update public.banco_boleta_lineas set nombre = case when coalesce(nombre, 'Por identificar') = 'Por identificar' then coalesce(nullif(trim(x.j ->> 'nombre'), ''), nombre) else nombre end, cuenta = coalesce(cuenta, nullif(trim(x.j ->> 'cuenta'), '')), identificador = coalesce(identificador, nullif(trim(x.j ->> 'identificador'), '')),
      descripcion = case when descripcion is null or descripcion ~* '^nota de (d[ée]bito|cr[ée]dito)' then coalesce(nullif(trim(x.j ->> 'descripcion'), ''), descripcion) else descripcion end, estatus = coalesce(estatus, nullif(trim(x.j ->> 'estatus'), '')) where id = l.id returning * into l;
    -- La cuenta bancaria del proveedor, si no tenía y no es de otro.
    v_cta := coalesce(nullif(trim(x.j ->> 'cuenta_real'), ''), l.cuenta);
    if l.proveedor_id is not null and l.tipo = 'PAGO' and length(coalesce(public.banco_cuenta_norm(v_cta), '')) >= 4 then
      select * into q from public.proveedores where id = l.proveedor_id for update;
      if nullif(trim(q.cuenta_bancaria), '') is null and not exists (select 1 from public.proveedores o where o.localidad_id = b.localidad_id and o.id <> q.id and o.estado <> 'INACTIVO' and public.banco_cuenta_norm(o.cuenta_bancaria) = public.banco_cuenta_norm(v_cta)) then
        update public.proveedores set cuenta_bancaria = v_cta, banco_id = coalesce(public.banco_de_nombre(b.localidad_id, x.j ->> 'banco'), banco_id), titular_cuenta = coalesce(titular_cuenta, l.nombre), moneda_id = coalesce(moneda_id, (select moneda_id from public.cuentas_bancarias where id = b.cuenta_bancaria_id)) where id = q.id;
        insert into public.banco_boleta_cuentas (localidad_id, cuenta, proveedor_id, nombre) values (b.localidad_id, v_cta, q.id, l.nombre) on conflict (localidad_id, cuenta) do nothing;
        v_k := v_k || format('cuenta bancaria de %s', q.nombre_comercial);
      end if;
    end if;
  end loop;
  return jsonb_build_object('id', b.id, 'cambios', to_jsonb(v_k), 'contabilizada', v_hecha);
end $$;

--   p: { localidad_id, filas: [{ n, cuenta_bancaria_id, lote, corto, fecha, valor, clase }] }. Por cada fila de la consulta: la boleta o el documento que ya existe y la comisión que cobró el banco.
create or replace function public.banco_boleta_lote_buscar(p jsonb) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_loc bigint := (p ->> 'localidad_id')::bigint;
begin
  perform public.banco_boleta_permiso(v_loc);
  return (select coalesce(jsonb_agg(jsonb_build_object('n', f.n, 'boleta', b.j, 'carga', case when b.j is null then c.j end, 'comision', coalesce(e.v, a.v), 'comision_de', case when e.v is not null then 'ESTADO' when a.v is not null then 'ANTERIOR' end) order by f.n), '[]'::jsonb)
    from jsonb_to_recordset(p -> 'filas') f(n integer, cuenta_bancaria_id bigint, lote text, corto text, fecha date, valor numeric, clase text)
    -- El mismo número de operación (o el corto del estado de cuenta) y el valor de la fila, solo o con la comisión del banco.
    left join lateral (select jsonb_build_object('id', q.id, 'numero', q.numero, 'lote', q.lote, 'fecha', q.fecha, 'valor', q.valor, 'archivo', q.archivo, 'usuario', q.usuario, 'en', q.creado_en, 'cuenta_bancaria_id', q.cuenta_bancaria_id) j from public.banco_boletas q
      where q.localidad_id = v_loc and q.estado = 'REGISTRADA' and q.cuenta_bancaria_id = f.cuenta_bancaria_id and abs(q.fecha - f.fecha) <= 7 and coalesce(q.datos ->> 'naturaleza', '') <> 'CREDITO' and q.valor between f.valor and f.valor + greatest(60, round(f.valor * 0.02, 2))
        and (public.banco_doc_mismo(q.lote, f.lote) or public.banco_doc_mismo(q.banco_documento, f.lote) or public.banco_doc_norm(q.lote) = public.banco_doc_norm(f.corto)) order by (public.banco_doc_norm(q.lote) = public.banco_doc_norm(f.lote)) desc, q.id limit 1) b on true
    left join lateral (select jsonb_build_object('id', k.id, 'lote', k.datos ->> 'lote', 'archivo', k.archivo, 'usuario', k.usuario, 'en', k.cargada_en) j from public.banco_boleta_cargas k
      where k.localidad_id = v_loc and k.boleta_id is null and nullif(k.datos ->> 'cuenta_bancaria_id', '')::bigint = f.cuenta_bancaria_id and nullif(k.datos ->> 'monto_total', '')::numeric between f.valor and f.valor + greatest(60, round(f.valor * 0.02, 2))
        and (public.banco_doc_mismo(k.datos ->> 'lote', f.lote) or public.banco_doc_norm(k.datos ->> 'lote') = public.banco_doc_norm(f.corto)) order by k.id limit 1) c on true
    left join lateral (select l.debito - f.valor v from public.banco_ec_lineas l join public.banco_estados_cuenta s on s.id = l.estado_cuenta_id where f.clase = 'EXTERIOR' and s.cuenta_bancaria_id = f.cuenta_bancaria_id and abs(l.fecha - f.fecha) <= 7 and l.debito >= f.valor and l.debito <= f.valor + greatest(60, round(f.valor * 0.02, 2))
        and (public.banco_doc_mismo(l.documento, f.lote) or public.banco_doc_norm(l.documento) = public.banco_doc_norm(f.corto)) order by l.id limit 1) e on true
    left join lateral (select l.monto v from public.banco_boleta_lineas l join public.banco_boletas q on q.id = l.boleta_id where f.clase = 'EXTERIOR' and q.localidad_id = v_loc and q.cuenta_bancaria_id = f.cuenta_bancaria_id and q.estado = 'REGISTRADA' and l.tipo = 'COMISION' and q.convenio = 'TRANSFERENCIA AL EXTERIOR' order by q.fecha desc, q.id desc limit 1) a on true);
end $$;

-- Al completar una boleta (768) el banco del proveedor puede venir por su nombre.
do $do$
declare v text; a text := 'if v_banco is not null and not exists (select 1 from public.bancos where id = v_banco';
begin
  v := pg_get_functiondef('public.banco_boleta_completar(jsonb)'::regprocedure);
  if v not like '%banco_de_nombre%' then
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_completar: ejecuta antes el 768.'; end if;
    execute replace(v, a, 'if v_banco is null and v_cta is not null and nullif(trim(x ->> ''banco_nombre''), '''') is not null then v_banco := public.banco_de_nombre(b.localidad_id, x ->> ''banco_nombre''); end if;
    ' || a);
  end if;
end $do$;

-- ---------- Parte 6: permisos ----------
revoke all on function public.banco_boleta_linea_q(bigint), public.nom_pago_saldo(bigint, bigint, bigint, bigint, bigint), public.nom_planilla_cuenta(bigint), public.nom_planilla_titulo(public.nom_planillas), public.nom_pago_revisar(), public.nom_pagos_protege(),
  public.banco_boleta_linea_empleado(bigint, jsonb, boolean), public.banco_de_nombre(bigint, text) from public, anon, authenticated;
revoke all on function public.nom_pagos_pendientes(bigint, bigint), public.banco_boleta_informar(jsonb), public.banco_boleta_lote_buscar(jsonb) from public, anon;
grant execute on function public.nom_pagos_pendientes(bigint, bigint), public.banco_boleta_informar(jsonb), public.banco_boleta_lote_buscar(jsonb) to authenticated;
notify pgrst, 'reload schema';
