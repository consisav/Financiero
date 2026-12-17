-- Script 461 · Organización 4 (TECNOALSA), empresa (localidad) 1: estado de cuenta bancario del sistema anterior,
--   de «CON_ESTADO_CUENTA_BANCO_TECNO.xlsx» (encabezado) y «CON_DET_ESTADO_CUENTA_BANCO_TECNO.xlsx» (10 líneas).
--   Se ejecuta después del script 460 (Carga de estado de cuenta y cierre mensual). Una sola vez: si la cuenta ya tiene el
--   estado de cuenta de noviembre de 2026, no hace nada.
--   · Cuenta 027-006935-4 (banco 2 del sistema anterior), noviembre de 2026, archivo «Ejemplo para migración Estados de Cuenta.xlsx»
--     cargado por FRA el 21-11-2026. Los archivos traen organización 7; se migra a Tecnoalsa (4), empresa 1, como se pidió.
--   · En el sistema anterior el DÉBITO aumenta el saldo y el CRÉDITO lo disminuye (vista de libros). Aquí la línea va como en el
--     banco: el DÉBITO anterior es un crédito (depósito o nota de crédito) y el CRÉDITO anterior es un débito (cheque o nota de débito).
--   · Saldo inicial 0.00 (saldo de la primera línea menos su movimiento) y saldo final 1,000.00 (saldo de la última línea).
--   · Todas las líneas quedan PENDIENTES; la línea 2 (TEST 2) estaba «encontrada» en el sistema anterior: enlázala con «Cruzar»
--     o a mano en Bancos › Procesos › Carga Estado de Cuenta Bancario.
--   Al final muestra el encabezado cargado y si cuadra.
set lock_timeout = '20s';

do $ec$
declare v_org bigint; v_loc bigint; v_cb bigint; v_ec bigint; v_lista text;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4'; end if;
  select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = 1;
  if v_loc is null then raise exception 'No existe la localidad 1 de la organización 4'; end if;

  select id into v_cb from public.cuentas_bancarias
   where localidad_id = v_loc and regexp_replace(coalesce(numero, ''), '[^0-9]', '', 'g') = '0270069354'
   order by id limit 1;
  if v_cb is null then
    select string_agg(numero, ', ' order by numero) into v_lista from public.cuentas_bancarias where localidad_id = v_loc;
    raise exception 'La empresa 1 de Tecnoalsa no tiene la cuenta bancaria 027-006935-4. Sus cuentas: %. Créala en Bancos › Cuentas bancarias y vuelve a ejecutar el script.', coalesce(v_lista, 'ninguna');
  end if;

  if exists (select 1 from public.banco_estados_cuenta where cuenta_bancaria_id = v_cb and anio = 2026 and mes = 11) then
    raise notice 'La cuenta 027-006935-4 ya tiene el estado de cuenta de noviembre de 2026: el script 461 no se vuelve a aplicar.'; return;
  end if;

  insert into public.banco_estados_cuenta (organizacion_id, localidad_id, cuenta_bancaria_id, anio, mes, formato, archivo,
                                           saldo_inicial, saldo_final, total_debitos, total_creditos)
  values (v_org, v_loc, v_cb, 2026, 11, 'SISTEMA ANTERIOR', 'Ejemplo para migración Estados de Cuenta.xlsx (FRA, 21-11-2026)',
          0.00, 1000.00, 3701.50, 4701.50)
  returning id into v_ec;

  insert into public.banco_ec_lineas (estado_cuenta_id, linea, fecha, documento, descripcion, debito, credito, saldo)
  select v_ec, x.lin, x.fec::date, x.doc, x.des, x.deb, x.cre, x.sal
    from (values
      ( 1, '2026-11-01', '25250101', 'TEST 1',     0.00,  101.50,  101.50),
      ( 2, '2026-10-22', '211361',   'TEST 2',   101.50,    0.00,    0.00),
      ( 3, '2026-11-03', '25250101', 'TEST 3',     0.00, 2500.00, 2500.00),
      ( 4, '2026-11-04', '25250101', 'TEST 4',     0.00,  100.00, 2600.00),
      ( 5, '2026-11-05', '25250101', 'TEST 5',   600.00,    0.00, 2000.00),
      ( 6, '2026-11-06', '25250101', 'TEST 6',     0.00, 1000.00, 3000.00),
      ( 7, '2026-11-07', '25250101', 'TEST 7',  1500.00,    0.00, 1500.00),
      ( 8, '2026-11-08', '25250101', 'TEST 8',     0.00,  800.00, 2300.00),
      ( 9, '2026-11-09', '25250101', 'TEST 9',     0.00,  200.00, 2500.00),
      (10, '2026-11-10', '25250101', 'TEST 10', 1500.00,    0.00, 1000.00)
    ) as x(lin, fec, doc, des, deb, cre, sal);
end;
$ec$;

-- Resultado: debe decir «cuadra = sí», 10 líneas, débitos 3,701.50, créditos 4,701.50 y saldo final 1,000.00.
select cb.numero as cuenta, e.anio, e.mes, e.estado, e.saldo_inicial, e.total_debitos, e.total_creditos, e.saldo_final,
       count(l.id) as lineas, sum(l.debito) as suma_debitos, sum(l.credito) as suma_creditos,
       case when e.saldo_inicial + sum(l.credito) - sum(l.debito) = e.saldo_final then 'sí' else 'no' end as cuadra
  from public.banco_estados_cuenta e
  join public.cuentas_bancarias cb on cb.id = e.cuenta_bancaria_id
  join public.localidades lo on lo.id = e.localidad_id and lo.correlativo = 1
  join public.organizaciones o on o.id = e.organizacion_id and o.codigo::text = '4'
  left join public.banco_ec_lineas l on l.estado_cuenta_id = e.id
 where regexp_replace(coalesce(cb.numero, ''), '[^0-9]', '', 'g') = '0270069354' and e.anio = 2026 and e.mes = 11
 group by cb.numero, e.id;
