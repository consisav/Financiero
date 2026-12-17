-- Script 462 · Revierte los DATOS que cargó el script 461 (estado de cuenta del sistema anterior en Tecnoalsa, empresa 1):
--   la información no corresponde a esta organización ni localidad. No toca la estructura del script 460.
--   · Borra el estado de cuenta de noviembre de 2026 de la cuenta 027-006935-4 cargado con formato «SISTEMA ANTERIOR»
--     (archivo «Ejemplo para migración Estados de Cuenta.xlsx») y sus 10 líneas.
--   · Si ya se aplicó a la conciliación, se detiene: revierte la aplicación en Bancos › Procesos › Carga Estado de Cuenta
--     Bancario y vuelve a ejecutar el script.
--   · Si desde sus líneas se registraron notas de débito o crédito, las notas no se borran: el script avisa sus folios para
--     que las anules en Bancos si corresponde.
--   Se puede ejecutar más de una vez.
set lock_timeout = '20s';

do $rv$
declare v_loc bigint; e record; v_notas text; v_n int := 0;
begin
  select l.id into v_loc from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
   where o.codigo::text = '4' and l.correlativo = 1;
  if v_loc is null then raise exception 'No existe la localidad 1 de la organización 4'; end if;

  for e in select ec.* from public.banco_estados_cuenta ec join public.cuentas_bancarias cb on cb.id = ec.cuenta_bancaria_id
            where ec.localidad_id = v_loc and ec.anio = 2026 and ec.mes = 11 and ec.formato = 'SISTEMA ANTERIOR'
              and ec.archivo like 'Ejemplo para migración Estados de Cuenta.xlsx%'
              and regexp_replace(coalesce(cb.numero, ''), '[^0-9]', '', 'g') = '0270069354' loop
    if e.estado = 'APLICADO' then
      raise exception 'El estado de cuenta % ya se aplicó a la conciliación: revierte la aplicación y vuelve a ejecutar el script 462.', e.id;
    end if;
    select string_agg(m.tipo || ' folio ' || m.folio, ', ' order by m.folio) into v_notas
      from public.banco_ec_lineas l join public.movimientos_bancarios m on m.id = l.movimiento_id
     where l.estado_cuenta_id = e.id and not l.automatica;
    if v_notas is not null then raise notice 'Notas registradas desde este estado de cuenta (no se borran): %.', v_notas; end if;
    delete from public.banco_estados_cuenta where id = e.id;  -- sus líneas se borran en cascada
    v_n := v_n + 1;
  end loop;
  raise notice 'Estados de cuenta del script 461 borrados: %.', v_n;
end;
$rv$;

-- Resultado: debe dar 0.
select count(*) as estados_del_461_que_quedan
  from public.banco_estados_cuenta ec join public.cuentas_bancarias cb on cb.id = ec.cuenta_bancaria_id
  join public.localidades lo on lo.id = ec.localidad_id and lo.correlativo = 1
  join public.organizaciones o on o.id = ec.organizacion_id and o.codigo::text = '4'
 where ec.anio = 2026 and ec.mes = 11 and ec.formato = 'SISTEMA ANTERIOR'
   and regexp_replace(coalesce(cb.numero, ''), '[^0-9]', '', 'g') = '0270069354';
