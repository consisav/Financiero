-- Nóminas · Mantenimientos › Salarios mínimos de Guatemala 2025 y 2026 (comunes a todas las empresas).
--   2026: Acuerdo Gubernativo 256-2025 (Diario de Centro América 22/12/2025), vigente del 01/01/2026 al 31/12/2026.
--   2025: Acuerdo Gubernativo 264-2024 (Diario de Centro América 27/12/2024), vigente del 01/01/2025 al 31/12/2025.
-- Circunscripción 1 = departamento de Guatemala; Circunscripción 2 = los demás departamentos.
-- Mensual = diario × 365 ÷ 12, según la tabla del Ministerio de Trabajo. La bonificación incentivo (Q250, Decreto 78-89,
-- reformado por el Decreto 37-2001) se paga aparte. Requiere el script 400. Se puede ejecutar más de una vez.

insert into public.nom_salarios_minimos (anio, actividad, circunscripcion, salario_diario, salario_mensual, bonificacion, acuerdo, activo)
values
  (2026, 'NO AGRÍCOLA',              'CIRCUNSCRIPCIÓN 1', 131.58, 4002.28, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2026, 'AGRÍCOLA',                 'CIRCUNSCRIPCIÓN 1', 124.64, 3791.20, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2026, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 1', 112.10, 3409.73, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2026, 'NO AGRÍCOLA',              'CIRCUNSCRIPCIÓN 2', 125.49, 3816.90, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2026, 'AGRÍCOLA',                 'CIRCUNSCRIPCIÓN 2', 119.21, 3625.89, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2026, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 2', 105.90, 3221.10, 250, 'AG 256-2025 (vigente 01/01/2026)', true),
  (2025, 'NO AGRÍCOLA',              'CIRCUNSCRIPCIÓN 1', 122.40, 3723.05, 250, 'AG 264-2024 (vigente 01/01/2025)', false),
  (2025, 'AGRÍCOLA',                 'CIRCUNSCRIPCIÓN 1', 118.14, 3593.55, 250, 'AG 264-2024 (vigente 01/01/2025)', false),
  (2025, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 1', 107.79, 3278.59, 250, 'AG 264-2024 (vigente 01/01/2025)', false),
  (2025, 'NO AGRÍCOLA',              'CIRCUNSCRIPCIÓN 2', 116.73, 3550.60, 250, 'AG 264-2024 (vigente 01/01/2025)', false),
  (2025, 'AGRÍCOLA',                 'CIRCUNSCRIPCIÓN 2', 112.99, 3436.86, 250, 'AG 264-2024 (vigente 01/01/2025)', false),
  (2025, 'EXPORTADORA Y DE MAQUILA', 'CIRCUNSCRIPCIÓN 2', 101.83, 3097.21, 250, 'AG 264-2024 (vigente 01/01/2025)', false)
on conflict (anio, actividad, circunscripcion) do update set
  salario_diario = excluded.salario_diario, salario_mensual = excluded.salario_mensual,
  bonificacion = excluded.bonificacion, acuerdo = excluded.acuerdo, activo = excluded.activo;

select anio, actividad, circunscripcion, salario_diario, salario_mensual, bonificacion, salario_mensual + bonificacion as total_mensual, acuerdo
from public.nom_salarios_minimos where anio in (2025, 2026) order by anio desc, circunscripcion, actividad;
