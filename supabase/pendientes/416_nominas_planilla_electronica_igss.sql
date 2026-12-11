-- 416 · Nóminas: datos para la planilla electrónica del IGSS (formato de archivo desde sistema propio, versión 2.2.0).
-- Patrono (Parámetros de nómina): número patronal, correo, actividad económica, centro de trabajo y tipo de planilla.
-- Puestos: código de ocupación del IGSS. Empleados: condición laboral (P/T) y tiempo de contrato (TC/TP).
alter table public.nom_parametros
  add column if not exists igss_numero_patronal text,
  add column if not exists igss_correo text,
  add column if not exists igss_actividad text,
  add column if not exists igss_departamento smallint,
  add column if not exists igss_municipio smallint,
  add column if not exists igss_centro_codigo integer not null default 1,
  add column if not exists igss_centro_nombre text,
  add column if not exists igss_centro_direccion text,
  add column if not exists igss_centro_zona smallint,
  add column if not exists igss_centro_telefono text,
  add column if not exists igss_centro_contacto text,
  add column if not exists igss_tipo_planilla integer not null default 1,
  add column if not exists igss_tipo_planilla_nombre text,
  add column if not exists igss_tipo_afiliado text not null default 'C',
  add column if not exists igss_periodo text not null default 'M';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'nom_parametros_igss_tipo_afiliado_chk') then
    alter table public.nom_parametros add constraint nom_parametros_igss_tipo_afiliado_chk check (igss_tipo_afiliado in ('C', 'S'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'nom_parametros_igss_periodo_chk') then
    alter table public.nom_parametros add constraint nom_parametros_igss_periodo_chk check (igss_periodo in ('M', 'C', 'S'));
  end if;
end $$;

alter table public.nom_puestos add column if not exists igss_ocupacion text;

alter table public.nom_empleados
  add column if not exists igss_condicion text not null default 'P',
  add column if not exists igss_tiempo_contrato text not null default 'TC';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'nom_empleados_igss_condicion_chk') then
    alter table public.nom_empleados add constraint nom_empleados_igss_condicion_chk check (igss_condicion in ('P', 'T'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'nom_empleados_igss_tiempo_chk') then
    alter table public.nom_empleados add constraint nom_empleados_igss_tiempo_chk check (igss_tiempo_contrato in ('TC', 'TP'));
  end if;
end $$;

notify pgrst, 'reload schema';
