-- 786 · Salarios mínimos 2027 (Acuerdo Gubernativo 244-2026, vigente desde el 01/01/2027).
-- Montos sin la bonificación incentivo de Q250.00, que se paga aparte. Repetible: no pisa lo que se haya corregido a mano.
insert into public.nom_salarios_minimos (anio, actividad, circunscripcion, salario_diario, salario_mensual, bonificacion, acuerdo, activo)
values
  (2027, 'NO AGRÍCOLA', 'CIRCUNSCRIPCIÓN 1', 142.11, 4322.46, 250, 'AG 244-2026 (vigente 01/01/2027)', true),
  (2027, 'AGRÍCOLA', 'CIRCUNSCRIPCIÓN 1', 132.12, 4018.67, 250, 'AG 244-2026 (vigente 01/01/2027)', true),
  (2027, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 1', 118.83, 3614.31, 250, 'AG 244-2026 (vigente 01/01/2027)', true),
  (2027, 'NO AGRÍCOLA', 'CIRCUNSCRIPCIÓN 2', 135.53, 4122.25, 250, 'AG 244-2026 (vigente 01/01/2027)', true),
  (2027, 'AGRÍCOLA', 'CIRCUNSCRIPCIÓN 2', 126.36, 3843.44, 250, 'AG 244-2026 (vigente 01/01/2027)', true),
  (2027, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 2', 112.25, 3414.37, 250, 'AG 244-2026 (vigente 01/01/2027)', true)
on conflict (anio, actividad, circunscripcion) do nothing;
