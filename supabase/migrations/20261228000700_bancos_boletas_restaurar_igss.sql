-- 700 · Boletas de pago: restaurar lo eliminado y formato propio para las planillas del IGSS.
--   Restaurar: desde la bitácora de eliminaciones, la boleta o el documento vuelve con su número, sus pagos, sus facturas y su archivo.
--   Si estaba contabilizada, se vuelve a contabilizar (nota de débito y partida nuevas, o la nota que ya existía) y a aplicar en banco.
--   IGSS: reparte el pago de la planilla entre la cuota laboral y la patronal, con las cuentas que usa la empresa.
--   Repetible: solo quita de la bitácora la ruta de los archivos que ya no existen en el almacenamiento.
begin;

alter table public.banco_boletas add column if not exists datos jsonb;
comment on column public.banco_boletas.datos is 'Datos propios del formato de la boleta (planilla del IGSS: patrono, recibo, vencimiento y firma electrónica).';
alter table public.banco_boletas_eliminadas add column if not exists restaurada_en timestamptz, add column if not exists restaurada_por text, add column if not exists restaurada_motivo text,
  add column if not exists restaurada_boleta_id bigint, add column if not exists restaurada_resultado text;
comment on table public.banco_boletas_eliminadas is 'Bitácora de eliminaciones de boletas de pago, con su justificación y la copia de los datos para restaurarlas. No se borra.';

update public.banco_boletas_eliminadas e set ruta = null where e.ruta is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'banco-boletas' and o.name = e.ruta);

create or replace function public.banco_boleta_restaurar(p_id bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare e public.banco_boletas_eliminadas; b public.banco_boletas; c public.banco_boleta_cargas; v_id bigint; v_lid bigint; v_ruta text; v_nota jsonb; v_c jsonb; v_aviso text; l jsonb; v_res text; v_num integer;
begin
  select * into e from public.banco_boletas_eliminadas where id = p_id for update;
  if e.id is null then raise exception 'La constancia de eliminación no existe.'; end if;
  perform public.banco_boleta_permiso(e.localidad_id);
  if e.restaurada_en is not null then raise exception 'La eliminación % ya se restauró.', e.numero; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la restauración.'; end if;
  if e.ruta is not null and exists (select 1 from storage.objects o where o.bucket_id = 'banco-boletas' and o.name = e.ruta) then v_ruta := e.ruta; end if;

  if e.datos ? 'carga' and not e.datos ? 'boleta' then
    if v_ruta is null then raise exception 'El archivo del documento ya no está guardado: vuelve a cargarlo.'; end if;
    c := jsonb_populate_record(null::public.banco_boleta_cargas, e.datos -> 'carga');
    if exists (select 1 from public.banco_boletas o where o.cuenta_bancaria_id = e.cuenta_bancaria_id and upper(o.lote) = upper(e.lote) and o.estado = 'REGISTRADA')
      or exists (select 1 from public.banco_boleta_cargas o where o.localidad_id = e.localidad_id and o.boleta_id is null and o.huella = c.huella and upper(o.datos ->> 'lote') is not distinct from upper(e.lote)) then raise exception 'El lote % ya se volvió a ingresar: no hace falta restaurarlo.', e.lote; end if;
    insert into public.banco_boleta_cargas (organizacion_id, localidad_id, ruta, archivo, tipo, tamano, datos, usuario, cargada_en, huella)
    values (c.organizacion_id, c.localidad_id, c.ruta, c.archivo, c.tipo, c.tamano, c.datos, c.usuario, c.cargada_en, c.huella) returning id into v_id;
    v_res := 'Documento cargado, por registrar';
    update public.banco_boletas_eliminadas set restaurada_en = now(), restaurada_por = public.banco_boleta_quien(), restaurada_motivo = left(trim(p_motivo), 300), restaurada_resultado = v_res where id = e.id;
    return jsonb_build_object('carga_id', v_id, 'resultado', v_res);
  end if;

  b := jsonb_populate_record(null::public.banco_boletas, e.datos -> 'boleta'); v_nota := nullif(e.datos -> 'nota', 'null'::jsonb);
  if b.estado = 'REGISTRADA' and exists (select 1 from public.banco_boletas o where o.cuenta_bancaria_id = b.cuenta_bancaria_id and upper(o.lote) = upper(b.lote) and o.estado = 'REGISTRADA') then
    raise exception 'El lote % ya se volvió a registrar: elimina primero esa boleta para restaurar esta.', b.lote; end if;
  perform pg_advisory_xact_lock(694, b.localidad_id::integer);
  -- Conserva su número; el aviso de «eliminada» no aplica a la misma boleta.
  perform set_config('fin.boleta_restaurar', 'si', true);
  insert into public.banco_boletas (organizacion_id, localidad_id, numero, cuenta_bancaria_id, lote, empresa, convenio, tipo_convenio, usuario_creador, cuenta_debitar, fecha, fecha_creacion, fecha_aplicacion, operaciones, monto_total, valor, observaciones,
    ruta, archivo, tipo, tamano, estado, motivo_anulacion, usuario, tipo_cambio, banco_documento, nota_enlazar_id, nota_nueva, huella, datos)
  values (b.organizacion_id, b.localidad_id, b.numero, b.cuenta_bancaria_id, b.lote, b.empresa, b.convenio, b.tipo_convenio, b.usuario_creador, b.cuenta_debitar, b.fecha, b.fecha_creacion, b.fecha_aplicacion, b.operaciones, b.monto_total, b.valor, b.observaciones,
    v_ruta, b.archivo, b.tipo, b.tamano, b.estado, b.motivo_anulacion, b.usuario, b.tipo_cambio, b.banco_documento, (select m.id from public.movimientos_bancarios m where m.id = b.nota_enlazar_id), coalesce(b.nota_nueva, false), b.huella, b.datos)
  returning id, numero into v_id, v_num;
  perform set_config('fin.boleta_restaurar', '', true);
  update public.banco_boletas set cargada_en = b.cargada_en, cargada_por = b.cargada_por, verificada_en = b.verificada_en, verificada_por = b.verificada_por, verificada_auto = coalesce(b.verificada_auto, false), reapertura_motivo = b.reapertura_motivo where id = v_id;
  for l in select x from jsonb_array_elements(e.datos -> 'lineas') x loop
    insert into public.banco_boleta_lineas (boleta_id, linea, cuenta, identificador, nombre, descripcion, estatus, monto, operada, num_facturas, proveedor_id, tipo, cuenta_id)
    values (v_id, (l ->> 'linea')::integer, l ->> 'cuenta', l ->> 'identificador', l ->> 'nombre', l ->> 'descripcion', l ->> 'estatus', (l ->> 'monto')::numeric, (l ->> 'operada')::boolean, (l ->> 'num_facturas')::integer,
      (select p.id from public.proveedores p where p.id = (l ->> 'proveedor_id')::bigint), coalesce(l ->> 'tipo', 'PAGO'), (select q.id from public.cuentas q where q.id = (l ->> 'cuenta_id')::bigint)) returning id into v_lid;
    insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono)
    select v_lid, f ->> 'numero', (select q.id from public.compras q where q.id = (f ->> 'compra_id')::bigint), (f ->> 'abono')::numeric from jsonb_array_elements(coalesce(l -> 'facturas', '[]'::jsonb)) f;
  end loop;
  update public.banco_boleta_reversiones r set boleta_id = v_id where r.localidad_id = e.localidad_id and r.boleta_id is null and (r.numero = e.reversion_numero or e.datos -> 'reversiones' @> to_jsonb(r.numero));

  v_res := case when b.estado = 'ANULADA' then 'Anulada, como estaba' else 'Registrada' end;
  if v_nota is not null and b.estado = 'REGISTRADA' then
    begin
      if b.nota_propia then update public.banco_boletas set nota_nueva = true, nota_enlazar_id = null where id = v_id;
      else update public.banco_boletas set nota_enlazar_id = (v_nota ->> 'id')::bigint where id = v_id; end if;
      v_c := public.banco_boleta_contabilizar(v_id, true); v_res := format('Contabilizada con la nota de débito %s', v_c ->> 'folio');
    exception when others then v_aviso := 'Quedó registrada, sin contabilizar: ' || sqlerrm; end;
    if v_c is not null and b.nota_propia and coalesce((v_nota ->> 'conciliado')::boolean, false) then
      begin perform public.banco_boleta_aplicar_banco(v_id, (v_nota ->> 'fecha_conciliado')::date); v_res := v_res || ' y aplicada en banco';
      exception when others then v_aviso := 'Falta aplicarla en banco: ' || sqlerrm; end;
    end if;
    if v_c is not null and b.cerrada_en is not null then
      begin perform public.banco_boleta_paso(v_id, 'CERRAR'); exception when others then null; end;
    end if;
  end if;
  if e.archivo is not null and v_ruta is null then v_aviso := concat_ws(' ', v_aviso, 'El archivo ya no está guardado: la boleta volvió sin su documento.'); end if;
  update public.banco_boletas_eliminadas set restaurada_en = now(), restaurada_por = public.banco_boleta_quien(), restaurada_motivo = left(trim(p_motivo), 300), restaurada_boleta_id = v_id, restaurada_resultado = left(concat_ws('. ', v_res, v_aviso), 500) where id = e.id;
  return jsonb_build_object('boleta_id', v_id, 'numero', v_num, 'fecha', b.fecha, 'resultado', v_res, 'aviso', v_aviso);
end $f$;

-- Reparto del pago de una planilla del IGSS entre sus cuentas por pagar.
create or replace function public.banco_boleta_igss(p_loc bigint, p_cuenta_bancaria bigint, p_monto numeric, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare v_cat bigint; x record; v_lab bigint; v_pat bigint; v_lm numeric; v_raz numeric; v_via text; v_ls jsonb;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select id into v_cat from public.catalogos_cuentas where localidad_id = p_loc order by (id = (select c.catalogo_id from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = p_cuenta_bancaria and b.localidad_id = p_loc)) desc nulls last, id limit 1;
  if v_cat is null or coalesce(p_monto, 0) <= 0 then return null; end if;
  -- El mismo pago ya está en bancos: se toma su contabilización, también los recargos.
  select m.id, m.folio into x from public.movimientos_bancarios m where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.valor = p_monto and abs(m.fecha - p_fecha) <= 10
    and (select sum(l.debe) from public.movimiento_lineas l where l.movimiento_id = m.id) = p_monto
    and exists (select 1 from public.movimiento_lineas l join public.cuentas c on c.id = l.cuenta_id where l.movimiento_id = m.id and l.debe > 0 and c.catalogo_id = v_cat and c.nombre ilike '%igss%') order by abs(m.fecha - p_fecha), m.id desc limit 1;
  if x.id is not null then
    select jsonb_agg(jsonb_build_object('clave', case when c.nombre ilike '%igss%' and c.nombre ilike '%laboral%' then 'IGSS-LABORAL' when c.nombre ilike '%igss%' and c.nombre ilike '%patronal%' then 'IGSS-PATRONAL' end,
      'concepto', case when c.nombre ilike '%igss%' and c.nombre ilike '%laboral%' then 'Cuota laboral' when c.nombre ilike '%igss%' and c.nombre ilike '%patronal%' then 'Cuota patronal' when c.nombre ilike '%recargo%' or c.nombre ilike '%multa%' then 'Recargos y multas' else initcap(c.nombre) end,
      'cuenta_id', c.id, 'monto', l.debe) order by l.linea) into v_ls from public.movimiento_lineas l join public.cuentas c on c.id = l.cuenta_id where l.movimiento_id = x.id and l.debe > 0;
    return jsonb_build_object('lineas', v_ls, 'via', format('Como la nota de débito %s, del mismo pago', x.folio));
  end if;
  -- La última planilla pagada: sus cuentas y la proporción entre las dos cuotas.
  select m.folio, q.lab, q.pat, q.vl, q.vp into x from public.movimientos_bancarios m
    cross join lateral (select max(c.id) filter (where c.nombre ilike '%laboral%') lab, max(c.id) filter (where c.nombre ilike '%patronal%') pat, sum(l.debe) filter (where c.nombre ilike '%laboral%') vl, sum(l.debe) filter (where c.nombre ilike '%patronal%') vp
      from public.movimiento_lineas l join public.cuentas c on c.id = l.cuenta_id where l.movimiento_id = m.id and l.debe > 0 and c.catalogo_id = v_cat and c.nombre ilike '%igss%') q
    where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and q.lab is not null and q.pat is not null order by m.fecha desc, m.id desc limit 1;
  if x.lab is not null then v_lab := x.lab; v_pat := x.pat; v_raz := x.vl / (x.vl + x.vp); v_via := format('En la misma proporción que la nota de débito %s', x.folio);
  else
    select c.id into v_lab from public.cuentas c where c.catalogo_id = v_cat and c.codigo like '2%' and c.nombre ilike '%igss%' and c.nombre ilike '%laboral%' and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1;
    select c.id into v_pat from public.cuentas c where c.catalogo_id = v_cat and c.codigo like '2%' and c.nombre ilike '%igss%' and c.nombre ilike '%patronal%' and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1;
    v_raz := 4.83 / 17.5; v_via := 'Cuota laboral 4.83 % y patronal 12.67 %';
  end if;
  v_lm := round(p_monto * v_raz, 2);
  return jsonb_build_object('via', v_via, 'lineas', jsonb_build_array(jsonb_build_object('clave', 'IGSS-LABORAL', 'concepto', 'Cuota laboral', 'cuenta_id', v_lab, 'monto', v_lm), jsonb_build_object('clave', 'IGSS-PATRONAL', 'concepto', 'Cuota patronal', 'cuenta_id', v_pat, 'monto', p_monto - v_lm)));
end $f$;

revoke all on function public.banco_boleta_restaurar(bigint, text), public.banco_boleta_igss(bigint, bigint, numeric, date) from public, anon;
grant execute on function public.banco_boleta_restaurar(bigint, text), public.banco_boleta_igss(bigint, bigint, numeric, date) to authenticated;

notify pgrst, 'reload schema';
commit;
select 'Script 700 aplicado: bitácora de eliminaciones con restauración y planillas del IGSS' as resultado;
