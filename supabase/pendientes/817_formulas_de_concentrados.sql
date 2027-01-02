-- Catálogo «Fórmulas de Concentrados»: cada fórmula con su especie, edad, galpón, lo que debe aportar y la fuente de donde sale.
-- Trae 8 fórmulas de referencia: 6 de gallina (de la pollita a la postura), 1 de caballo y 1 mixta. Las confirma el nutricionista
-- con el análisis de la materia prima. Se puede repetir: no cambia lo que ya exista ni lo que se haya editado.
alter table public.con_materias add column if not exists fosforo numeric, add column if not exists lisina numeric, add column if not exists metionina numeric,
  add column if not exists sodio numeric, add column if not exists grasa numeric, add column if not exists fibra numeric;
create table if not exists public.con_formula_guias (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  formula_id bigint not null unique references public.avi_formulas (id) on delete cascade, etapa_id bigint references public.con_etapas (id),
  orden integer not null default 99, uso text, semana_desde integer, semana_hasta integer, consumo_min numeric, consumo_max numeric,
  metas jsonb not null default '{}', fuente text, fuente_url text check (fuente_url is null or fuente_url ~ '^https://'), edicion text, cuidado text, es_ejemplo boolean not null default false,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists con_formula_guias_localidad_idx on public.con_formula_guias (localidad_id);
create index if not exists con_formula_guias_organizacion_idx on public.con_formula_guias (organizacion_id);
create index if not exists con_formula_guias_etapa_idx on public.con_formula_guias (etapa_id);
do $$
declare t text := 'con_formula_guias';
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
  execute format('drop policy if exists %I on public.%I', t || ': leer', t);
  execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])))', t || ': leer', t);
  execute format('drop policy if exists "solo mis localidades" on public.%I', t);
  execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]))', t);
  execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
  execute format('drop trigger if exists zz_limitar_empresa on public.%I', t); execute format('create trigger zz_limitar_empresa before insert or delete or update on public.%I for each row execute function public.limitar_empresa()', t);
end $$;

-- Guarda la fórmula (sus ingredientes deben sumar 100 libras) y su guía en un solo paso.
create or replace function public.con_formula_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_org bigint := public.con_loc_int(p_loc); v_id bigint; v_e bigint := nullif(p->>'etapa_id', '')::bigint; v_c text; v_no text; v_url text := nullif(btrim(p->>'fuente_url'), '');
begin
  perform public.exigir_empresa(p_loc);
  if v_e is not null then
    select s.clave into v_c from public.con_etapas t join public.con_especies s on s.id = t.especie_id where t.id = v_e and t.localidad_id = p_loc; if v_c is null then raise exception 'La etapa no es de esta empresa.'; end if;
    select string_agg(i.nombre, ', ') into v_no from jsonb_array_elements(p->'lineas') x join public.con_materias m on m.insumo_id = (x->>'insumo_id')::bigint and v_c = any (m.especies_no) join public.avi_insumos i on i.id = m.insumo_id where (x->>'porcentaje')::numeric > 0;
    if v_no is not null then raise exception 'Prohibido para esa especie: %.', v_no; end if;
  end if;
  if exists (select 1 from jsonb_array_elements(p->'lineas') x where not exists (select 1 from public.avi_insumos i where i.id = (x->>'insumo_id')::bigint and i.localidad_id = p_loc)) then raise exception 'Hay un ingrediente que no es de esta empresa.'; end if;
  if v_url is not null and v_url !~ '^https://' then raise exception 'La dirección de la fuente debe empezar con https://'; end if;
  if (p->>'semana_desde')::integer > (p->>'semana_hasta')::integer then raise exception 'La edad final no puede ser menor que la inicial.'; end if;
  v_id := public.avi_formula_guardar(p_loc, p_id, p);
  insert into public.con_formula_guias as g (organizacion_id, localidad_id, formula_id, etapa_id, orden, uso, semana_desde, semana_hasta, consumo_min, consumo_max, metas, fuente, fuente_url, edicion, cuidado)
  values (v_org, p_loc, v_id, v_e, coalesce((p->>'orden')::integer, 99), public.avi_t_int(p->>'uso'), (p->>'semana_desde')::integer, (p->>'semana_hasta')::integer, (p->>'consumo_min')::numeric, (p->>'consumo_max')::numeric, coalesce(p->'metas', '{}'), public.avi_t_int(p->>'fuente'), v_url, public.avi_t_int(p->>'edicion'), public.avi_t_int(p->>'cuidado'))
  on conflict (formula_id) do update set etapa_id = excluded.etapa_id, orden = coalesce((p->>'orden')::integer, g.orden), uso = excluded.uso, semana_desde = excluded.semana_desde, semana_hasta = excluded.semana_hasta, consumo_min = excluded.consumo_min, consumo_max = excluded.consumo_max, metas = excluded.metas, fuente = excluded.fuente, fuente_url = excluded.fuente_url, edicion = excluded.edicion, cuidado = excluded.cuidado;
  return v_id;
end $$;

-- Carga lo que falte: materias primas con su composición usual, etapas y las 8 fórmulas de referencia.
create or replace function public.con_formulas_base(p_loc bigint) returns integer language plpgsql security definer set search_path to '' as $$
declare o bigint := public.con_loc_int(p_loc); x record; v_id bigint; v_l jsonb; n integer := 0; k integer;
begin
  perform public.exigir_empresa(p_loc); perform public.con_base(p_loc);
  insert into public.con_especies (organizacion_id, localidad_id, codigo, nombre, clave, formas, cuidado) values (o, p_loc, 'ES-06', 'VARIAS ESPECIES', 'CABALLO', 'HARINA O PELLET', 'SE PRODUCE CON LAS REGLAS DEL CABALLO, QUE SON LAS MÁS ESTRICTAS: SIN MEDICAMENTOS NI IONÓFOROS.') on conflict do nothing;
  insert into public.con_etapas (organizacion_id, localidad_id, especie_id, codigo, nombre, forma, proteina_min, grasa_min, fibra_max, humedad_max, calcio_min, calcio_max, fosforo_min, almidon_max, particula_min, particula_max, aflatoxina_max, fumonisina_max, don_max, dias_vida)
  select o, p_loc, e.id, v.c, v.n, v.f, v.pr, v.gr, v.fi, 13, v.ca, v.cb, v.fo, null, v.pa, v.pb, 20, v.fu, 5, 60 from (values
    ('ES-01', 'GA-05', 'INICIACIÓN 2', 'MIGAJA', 16.7, 2.5, 6, 0.9, 1.3, 0.4, 600, 1000, 50), ('ES-01', 'GA-06', 'CRECIMIENTO DE POLLITA', 'HARINA', 15.5, 2.5, 7, 0.9, 1.2, 0.4, 800, 1300, 50), ('ES-01', 'GA-07', 'DESARROLLO DE POLLA', 'HARINA', 15, 2.5, 8, 0.85, 1.2, 0.35, 800, 1300, 50),
    ('ES-01', 'GA-08', 'PREPOSTURA', 'HARINA', 16.3, 2.5, 7, 2, 2.8, 0.4, 800, 1300, 50), ('ES-06', 'VE-01', 'MIXTO DE GRANJA', 'PELLET', 16, 2.5, 8, 0.8, 1.3, 0.35, 600, 1000, 5)) v(e, c, n, f, pr, gr, fi, ca, cb, fo, pa, pb, fu)
  join public.con_especies e on e.localidad_id = p_loc and e.codigo = v.e on conflict do nothing;
  -- Composición usual de cada materia prima (fósforo disponible y aminoácidos digestibles): se ajusta con el análisis del proveedor.
  for x in select * from (values
    ('MAÍZ FINO', 'GRANO', 8, 3350, 0.02, 0.08, 0.22, 0.16, 0.02, 3.6, 2.2), ('MAÍZ QUEBRADO', 'GRANO', 8, 3350, 0.02, 0.08, 0.22, 0.16, 0.02, 3.6, 2.2), ('HARINA DE SOYA', 'HARINA PROTEICA', 46, 2400, 0.3, 0.22, 2.55, 0.58, 0.02, 1.5, 3.9), ('AFRECHO DE TRIGO', 'HARINA PROTEICA', 15.5, 1300, 0.12, 0.3, 0.45, 0.18, 0.03, 3.5, 10),
    ('ACEITE VEGETAL', 'LÍQUIDO', 0, 8800, 0, 0, 0, 0, 0, 99, 0), ('CARBONATO DE CALCIO', 'ADITIVO', 0, 0, 38, 0, 0, 0, 0.06, 0, 0), ('SAL', 'ADITIVO', 0, 0, 0, 0, 0, 0, 39, 0, 0), ('FOSFATO DICÁLCICO', 'ADITIVO', 0, 0, 22, 18.5, 0, 0, 0.1, 0, 0), ('DL-METIONINA', 'ADITIVO', 58, 3600, 0, 0, 0, 99, 0, 0, 0),
    ('L-LISINA HCL', 'ADITIVO', 94, 3900, 0, 0, 78.8, 0, 0, 0, 0), ('PREMEZCLA VITAMÍNICA Y MINERAL', 'ADITIVO', 0, 0, 0, 0, 0, 0, 0, 0, 0), ('AVENA EN GRANO', 'GRANO', 11.5, 2600, 0.08, 0.12, 0.35, 0.15, 0.05, 4.8, 10.8), ('ALFALFA DESHIDRATADA', 'HARINA PROTEICA', 17, 1300, 1.4, 0.22, 0.55, 0.18, 0.1, 2.5, 25), ('MELAZA DE CAÑA', 'LÍQUIDO', 4, 2000, 0.8, 0.05, 0, 0, 0.2, 0, 0)
  ) v(nom, gru, pr, en, ca, fo, li, me, so, gr, fi) loop
    select id into v_id from public.avi_insumos where localidad_id = p_loc and tipo = 'MATERIA PRIMA' and nombre = x.nom order by id limit 1;
    if v_id is null then
      select count(*) + 1 into k from public.avi_insumos where localidad_id = p_loc and codigo like 'MP-%'; while exists (select 1 from public.avi_insumos where localidad_id = p_loc and codigo = 'MP-' || lpad(k::text, 2, '0')) loop k := k + 1; end loop;
      insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad, proteina, energia, calcio) values (o, p_loc, 'MP-' || lpad(k::text, 2, '0'), x.nom, 'MATERIA PRIMA', 'LIBRA', x.pr, x.en, x.ca) returning id into v_id; n := n + 1;
    end if;
    insert into public.con_materias (organizacion_id, localidad_id, insumo_id, grupo, notas) values (o, p_loc, v_id, x.gru, case when x.nom like 'PREMEZCLA%' then 'SIN MEDICAMENTO. LA DOSIS LA INDICA SU FABRICANTE.' end) on conflict (insumo_id) do nothing;
    update public.con_materias set fosforo = coalesce(fosforo, x.fo), lisina = coalesce(lisina, x.li), metionina = coalesce(metionina, x.me), sodio = coalesce(sodio, x.so), grasa = coalesce(grasa, x.gr), fibra = coalesce(fibra, x.fi) where insumo_id = v_id and num_nulls(fosforo, lisina, metionina, sodio, grasa, fibra) > 0;
  end loop;
  for x in select * from (values
    (1, 'POLLITA INICIO, 0 A 3 SEMANAS', 'GA-01', 'INICIACIÓN', 'INICIO', 'GALPÓN DE CRÍA', 0, 3, 16, 23, '{"proteina":[18.52,null],"energia":[2900,3050],"calcio":[1.05,1.15],"fosforo":[0.45,null],"lisina":[1,null],"metionina":[0.5,null],"sodio":[0.18,0.25]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'EN MIGAJA Y A LIBRE CONSUMO. EL CAMBIO LO MANDA EL PESO DE LA POLLITA (186 A 197 G), NO LA EDAD.',
      '{"MAÍZ FINO":65.1,"HARINA DE SOYA":29.75,"ACEITE VEGETAL":0.5,"CARBONATO DE CALCIO":1.5,"FOSFATO DICÁLCICO":1.8,"SAL":0.45,"DL-METIONINA":0.25,"L-LISINA HCL":0.15,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (2, 'POLLITA INICIO 2, 4 A 6 SEMANAS', 'GA-05', 'INICIACIÓN', 'INICIO', 'GALPÓN DE CRÍA', 4, 6, 26, 40, '{"proteina":[16.73,null],"energia":[2850,3000],"calcio":[1,1.1],"fosforo":[0.44,null],"lisina":[0.87,null],"metionina":[0.43,null],"sodio":[0.18,0.25]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'SE CAMBIA AL LLEGAR A 456 A 482 G DE PESO. PASA DE MIGAJA A HARINA POCO A POCO.',
      '{"MAÍZ FINO":66.15,"HARINA DE SOYA":21.75,"AFRECHO DE TRIGO":7.5,"CARBONATO DE CALCIO":1.5,"FOSFATO DICÁLCICO":1.75,"SAL":0.45,"DL-METIONINA":0.2,"L-LISINA HCL":0.2,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (3, 'CRECIMIENTO DE POLLITA, 7 A 12 SEMANAS', 'GA-06', 'CRECIMIENTO', 'CRECIMIENTO', 'GALPÓN DE LEVANTE', 7, 12, 43, 68, '{"proteina":[15.51,null],"energia":[2700,2850],"calcio":[0.95,1.05],"fosforo":[0.43,null],"lisina":[0.76,null],"metionina":[0.36,null],"sodio":[0.18,0.25]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'HARINA PAREJA PARA QUE NO ESCOJAN. SE CAMBIA AL LLEGAR A 1,046 A 1,105 G DE PESO.',
      '{"MAÍZ FINO":62.75,"HARINA DE SOYA":17,"AFRECHO DE TRIGO":16,"CARBONATO DE CALCIO":1.4,"FOSFATO DICÁLCICO":1.6,"SAL":0.45,"DL-METIONINA":0.15,"L-LISINA HCL":0.15,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (4, 'DESARROLLO DE POLLA, 13 A 15 SEMANAS', 'GA-07', 'DESARROLLO', 'DESARROLLO', 'GALPÓN DE LEVANTE', 13, 15, 66, 75, '{"proteina":[15,null],"energia":[2600,2750],"calcio":[0.9,1],"fosforo":[0.38,null],"lisina":[0.62,null],"metionina":[0.29,null],"sodio":[0.18,0.25]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'NO USES ALIMENTO MUY CONCENTRADO: LA FIBRA PREPARA EL BUCHE PARA COMER MÁS EN POSTURA.',
      '{"MAÍZ FINO":59.35,"HARINA DE SOYA":14.75,"AFRECHO DE TRIGO":22,"CARBONATO DE CALCIO":1.5,"FOSFATO DICÁLCICO":1.3,"SAL":0.45,"DL-METIONINA":0.1,"L-LISINA HCL":0.05,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (5, 'PREPOSTURA, 16 SEMANAS AL PRIMER HUEVO', 'GA-08', 'PREPOSTURA', 'PREPOSTURA', 'GALPÓN DE POSTURA', 16, 18, 73, 82, '{"proteina":[16.3,null],"energia":[2650,2800],"calcio":[2.5,2.7],"fosforo":[0.42,null],"lisina":[0.75,null],"metionina":[0.38,null],"sodio":[0.18,0.25]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'NO ANTES DE LAS 15 SEMANAS NI DESPUÉS DEL PRIMER HUEVO: SU CALCIO NO ALCANZA PARA PRODUCIR.',
      '{"MAÍZ FINO":60.5,"HARINA DE SOYA":21.25,"AFRECHO DE TRIGO":10,"CARBONATO DE CALCIO":5.5,"FOSFATO DICÁLCICO":1.6,"SAL":0.45,"DL-METIONINA":0.15,"L-LISINA HCL":0.05,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (6, 'GALLINA EN POSTURA, DESDE EL PRIMER HUEVO', 'GA-02', 'POSTURA 1', 'POSTURA', 'GALPÓN DE POSTURA', 18, 45, 105, 115, '{"proteina":[16.23,null],"energia":[2780,3000],"calcio":[3.64,4.2],"fosforo":[0.39,null],"lisina":[0.75,null],"metionina":[0.38,null],"sodio":[0.16,0.2]}', 'HY-LINE BROWN MAX, GUÍA DE PONEDORAS COMERCIALES', 'https://www.hyline.com/filesimages/Hy-Line-Products/Hy-Line-Product-PDFs/Brown/Brown%20Max/MAX%20STD%20ENG.pdf', '2025', 'CALCULADA PARA 110 G POR GALLINA AL DÍA; SI COMEN MENOS, NECESITA MÁS NUTRIENTES. DESDE LA SEMANA 34 SUBE EL CALCIO. PARTE DEL CARBONATO EN GRANO GRUESO (2 A 4 MM).',
      '{"MAÍZ FINO":64.35,"HARINA DE SOYA":24,"ACEITE VEGETAL":0.5,"CARBONATO DE CALCIO":8.6,"FOSFATO DICÁLCICO":1.55,"SAL":0.35,"DL-METIONINA":0.15,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (7, 'CABALLO ADULTO, MANTENIMIENTO Y TRABAJO LIGERO', 'CA-01', null, 'OTRAS ESPECIES', 'CABALLERIZA', null::int, null::int, null::int, null::int, '{"proteina":[12,14],"calcio":[0.7,1],"fosforo":[0.3,null],"sodio":[0.2,0.5],"grasa":[3,8],"fibra":[11,18]}', 'MANUAL VETERINARIO MERCK, NECESIDADES DE LOS EQUINOS; LÍMITES DE LA ETAPA DE LA PLANTA', 'https://www.merckvetmanual.com/management-and-nutrition/nutrition-horses/nutritional-requirements-of-horses-and-other-equids', 'FEBRERO DE 2026', 'COMPLEMENTA AL FORRAJE, QUE DEBE SER AL MENOS 1.5 A 2 % DEL PESO DEL CABALLO AL DÍA. MÁS CALCIO QUE FÓSFORO. NUNCA CON IONÓFOROS (MONENSINA Y OTROS): LO MATAN. CAMBIO DE ALIMENTO EN 10 A 14 DÍAS.',
      '{"AVENA EN GRANO":34.05,"ALFALFA DESHIDRATADA":24,"MAÍZ FINO":14,"AFRECHO DE TRIGO":14,"HARINA DE SOYA":3,"MELAZA DE CAÑA":7,"ACEITE VEGETAL":1,"CARBONATO DE CALCIO":0.7,"FOSFATO DICÁLCICO":1.05,"SAL":0.7,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}'),
    (8, 'MIXTO DE GRANJA, GALLINAS Y CABALLOS', 'VE-01', null, 'OTRAS ESPECIES', 'GALPÓN Y CABALLERIZA', null::int, null::int, null::int, null::int, '{"proteina":[16,17.5],"energia":[2550,2850],"calcio":[0.9,1.2],"fosforo":[0.4,null],"lisina":[0.75,null],"metionina":[0.34,null],"sodio":[0.18,0.3],"fibra":[null,8]}', 'UNIVERSIDAD DE KENTUCKY, ALIMENTO PARA TODA EDAD (16 % DE PROTEÍNA); MERCK, NECESIDADES DE LAS AVES', 'https://poultry.extension.org/articles/feeds-and-feeding-of-poultry/feeding-chickens-for-egg-production/', 'CONSULTADO EN ENERO DE 2027', 'SIN MEDICAMENTOS. NO SUSTITUYE AL ALIMENTO DE POSTURA: A LAS GALLINAS QUE PONEN DALES CONCHILLA DE OSTRA APARTE. AL CABALLO, SOLO COMO COMPLEMENTO DEL FORRAJE.',
      '{"MAÍZ FINO":50.5,"AVENA EN GRANO":10,"HARINA DE SOYA":17.75,"AFRECHO DE TRIGO":10,"ALFALFA DESHIDRATADA":5,"MELAZA DE CAÑA":2.75,"CARBONATO DE CALCIO":1.4,"FOSFATO DICÁLCICO":1.45,"SAL":0.4,"DL-METIONINA":0.15,"L-LISINA HCL":0.1,"PREMEZCLA VITAMÍNICA Y MINERAL":0.5}')
  ) v(ord, nom, eta, fas, tip, uso, de, ha, c1, c2, metas, fue, url, edi, cui, ing) loop
    if exists (select 1 from public.avi_formulas where localidad_id = p_loc and nombre = x.nom) or exists (select 1 from public.con_formula_guias g where g.localidad_id = p_loc and g.orden = x.ord) then continue; end if;
    select jsonb_agg(jsonb_build_object('insumo_id', (select i.id from public.avi_insumos i where i.localidad_id = p_loc and i.tipo = 'MATERIA PRIMA' and i.nombre = j.key order by i.id limit 1), 'porcentaje', j.value)) into v_l from jsonb_each(x.ing::jsonb) j;
    v_id := public.con_formula_guardar(p_loc, null, jsonb_build_object('nombre', x.nom, 'lineas', v_l, 'orden', x.ord, 'uso', x.uso, 'semana_desde', x.de, 'semana_hasta', x.ha, 'consumo_min', x.c1, 'consumo_max', x.c2, 'metas', x.metas::jsonb, 'fuente', x.fue, 'fuente_url', x.url, 'edicion', x.edi, 'cuidado', x.cui,
      'etapa_id', (select id from public.con_etapas where localidad_id = p_loc and codigo = x.eta), 'fase_id', (select min(id) from public.avi_fases where localidad_id = p_loc and nombre = x.fas), 'notas', 'FÓRMULA DE REFERENCIA: LA CONFIRMA EL NUTRICIONISTA CON EL ANÁLISIS DE LA MATERIA PRIMA.'));
    update public.avi_insumos i set concentrado_tipo_id = coalesce(i.concentrado_tipo_id, (select min(t.id) from public.avi_concentrado_tipos t where t.localidad_id = p_loc and t.nombre = x.tip)), lb_saco = coalesce(i.lb_saco, 100) from public.avi_formulas f where f.id = v_id and i.id = f.insumo_id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.con_formula_guardar(bigint, bigint, jsonb), public.con_formulas_base(bigint) from public, anon;
grant execute on function public.con_formula_guardar(bigint, bigint, jsonb), public.con_formulas_base(bigint) to authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'catalogos', 'Producto', 'con-formulas-catalogo', 'Fórmulas de Concentrados', 1151 from public.modulos_sistema m where m.siglas = 'CDO' and not exists (select 1 from public.opciones_sistema s where s.modulo_id = m.id and s.clave = 'con-formulas-catalogo');

-- Se cargan en las plantas que ya tienen su catálogo base.
do $$
declare x record; v_u uuid := (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1); v_antes text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
  for x in select localidad_id from public.con_parametros loop raise notice 'Empresa %: % registros nuevos', x.localidad_id, public.con_formulas_base(x.localidad_id); end loop;
  perform set_config('request.jwt.claims', coalesce(v_antes, ''), true);
end $$;
notify pgrst, 'reload schema';
