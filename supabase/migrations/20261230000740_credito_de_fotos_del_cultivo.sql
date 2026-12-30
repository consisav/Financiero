-- Cultivo de Tomate: el catálogo recibe la nota de cada fotografía para mostrar su autor y su licencia.
-- Requiere el 736. Se puede repetir.
do $$
declare v_def text; a constant text := $a$'titulo', x.titulo, 'principal', x.principal$a$; n constant text := $a$'titulo', x.titulo, 'nota', x.nota, 'principal', x.principal$a$;
begin
  if to_regprocedure('public.cul_inventario(bigint)') is null then raise exception 'Ejecuta antes el script 736.'; end if;
  v_def := pg_get_functiondef('public.cul_inventario(bigint)'::regprocedure);
  if position(n in v_def) > 0 then return; end if;
  if position(a in v_def) = 0 then raise exception 'La función cul_inventario no es la esperada: repite el script 736 y luego este.'; end if;
  execute replace(v_def, a, n);
end $$;
notify pgrst, 'reload schema';
