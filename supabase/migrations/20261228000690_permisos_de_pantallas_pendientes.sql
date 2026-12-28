-- 690 · Permisos pendientes.
--   1) Registra en Roles módulos las pantallas del menú que no estaban en el catálogo de opciones. Los roles con acceso total
--      las reciben solos (disparador opciones_sistema_acceso_total); a los demás roles se las asigna un administrador.
--   2) Siete funciones de uso interno dejan de poder llamarse sin iniciar sesión. Los usuarios del sistema siguen igual.
--   Se puede repetir: lo que ya existe no se toca.

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, v.grupo, v.subgrupo, v.clave, v.nombre, (select coalesce(max(orden), 0) from public.opciones_sistema) + row_number() over (order by v.n)
from (values
  (1, 10, 'registros', 'Personas', 'datos-personas', 'Datos Personas'),
  (2, 10, 'registros', 'Personas', 'consulta-personas', 'Consulta Personas'),
  (3, 1, 'reportes', 'Libros contables', 'balanza-de-comprobacion', 'Balanza de comprobación'),
  (4, 1, 'reportes', 'Cierre y análisis', 'sintesis-cierres', 'Síntesis por cuenta'),
  (5, 1, 'reportes', 'Cierre y análisis', 'sintesis-centros', 'Síntesis por centro de costo'),
  (6, 2, 'procesos', 'Ventas Inteligentes', 'generar-ventas', 'Generar Ventas'),
  (7, 2, 'procesos', 'Ventas Inteligentes', 'consulta-ventas', 'Consulta de Ventas'),
  (8, 2, 'procesos', 'Ventas Inteligentes', 'ganancia-neta', 'Cálculo de la ganancia neta'),
  (9, 2, 'procesos', 'Procesos', 'carga-xml-fel', 'Carga XML FEL'),
  (10, 2, 'procesos', 'Procesos', 'operaciones-sat-ventas', 'Operaciones SAT'),
  (11, 2, 'procesos', 'Cuentas x Cobrar', 'cxc-antiguedad', 'Antigüedad de Saldos'),
  (12, 2, 'catalogos', 'Productos', 'armar-producto', 'Armar producto'),
  (13, 2, 'registros', 'Facturas', 'facturas-fel-anteriores', 'Facturas FEL anteriores'),
  (14, 2, 'registros', 'Facturas', 'libro-ventas-anterior', 'Libro de ventas anterior'),
  (15, 2, 'registros', 'Facturas', 'envios-productos', 'Envíos de Productos'),
  (16, 2, 'reportes', 'Reportes de ventas', 'reporte-cuentas-por-cobrar', 'Cuentas por cobrar'),
  (17, 2, 'reportes', 'Reportes de ventas', 'reportes-gerenciales', 'Reportes Gerenciales'),
  (18, 12, 'procesos', 'Procesos', 'carga-xml-fel', 'Carga XML FEL'),
  (19, 12, 'procesos', 'Procesos', 'operaciones-sat-compras', 'Operaciones SAT'),
  (20, 12, 'procesos', 'Cuentas x Pagar', 'cxp-antiguedad', 'Antigüedad de saldos'),
  (21, 12, 'registros', 'Órdenes de compra', 'consulta-de-ordenes', 'Consulta de Órdenes'),
  (22, 12, 'registros', 'Órdenes de compra', 'recepcion-de-mercaderia', 'Recepción de mercadería'),
  (23, 12, 'registros', 'Órdenes de compra', 'notas-de-credito-proveedores', 'Notas de crédito de proveedores'),
  (24, 12, 'mantenimientos', 'Precios', 'precios-proveedores', 'Listas de precios de proveedores'),
  (25, 12, 'reportes', 'Reportes de compras', 'compras-por-periodo', 'Compras por período'),
  (26, 12, 'reportes', 'Reportes de compras', 'compras-por-proveedor', 'Compras por proveedor'),
  (27, 12, 'reportes', 'Reportes de compras', 'reporte-cuentas-por-pagar', 'Cuentas por pagar'),
  (28, 12, 'reportes', 'Reportes de compras', 'grafica-de-compras', 'Gráfica de compras'),
  (29, 7, 'catalogos', 'Parámetros', 'sat-parametros-cargas', 'Parámetros de cargas'),
  (30, 7, 'mantenimientos', 'FEL', 'sat-mant-errores', 'Errores FEL'),
  (31, 7, 'procesos', 'Facturas SAT', 'obtener-facturas-sat', 'Obtener Facturas Compras'),
  (32, 7, 'procesos', 'Facturas SAT', 'obtener-facturas-ventas-sat', 'Obtener Facturas Ventas'),
  (33, 7, 'procesos', 'Impuestos', 'retenciones-periodo', 'Retenciones del período'),
  (34, 7, 'procesos', 'Impuestos', 'impuestos-regimen', 'Cálculo de impuestos del régimen'),
  (35, 6, 'catalogos', 'Aduanas', 'com-tipos-documento', 'Tipos de documento'),
  (36, 6, 'catalogos', 'Aduanas', 'com-parametros', 'Parámetros generales'),
  (37, 6, 'registros', 'Importaciones', 'com-recibos', 'Recibos de gastos'),
  (38, 6, 'reportes', 'Reportes', 'com-recibos-pendientes', 'Recibos pendientes de factura'),
  (39, 6, 'mantenimientos', 'Importaciones', 'com-bitacora-reversiones', 'Bitácora de reversiones'),
  (40, 3, 'catalogos', 'Productos', 'armar-producto', 'Armar producto'),
  (41, 3, 'reportes', 'Reportes de inventario', 'existencias-inventario', 'Existencias'),
  (42, 3, 'reportes', 'Reportes de inventario', 'rotacion-de-inventario', 'Rotación'),
  (43, 5, 'catalogos', 'Catálogos de activos', 'af-tipos', 'Tipos de activo'),
  (44, 5, 'catalogos', 'Catálogos de activos', 'af-ubicaciones', 'Ubicaciones'),
  (45, 5, 'catalogos', 'Catálogos de activos', 'af-responsables', 'Responsables'),
  (46, 5, 'catalogos', 'Catálogos de activos', 'af-metodos', 'Métodos de depreciación'),
  (47, 5, 'registros', 'Movimientos de activos', 'af-altas', 'Altas de activos'),
  (48, 5, 'registros', 'Movimientos de activos', 'af-asignaciones', 'Asignación de Activos'),
  (49, 5, 'registros', 'Movimientos de activos', 'af-bajas', 'Bajas'),
  (50, 5, 'registros', 'Movimientos de activos', 'af-traslados', 'Traslados'),
  (51, 5, 'registros', 'Movimientos de activos', 'af-revaluaciones', 'Revaluaciones'),
  (52, 5, 'mantenimientos', 'Parámetros de depreciación', 'af-vidas-utiles', 'Vidas útiles'),
  (53, 5, 'mantenimientos', 'Parámetros de depreciación', 'af-porcentajes', 'Porcentajes de depreciación'),
  (54, 5, 'procesos', 'Procesos de activos', 'af-depreciacion', 'Depreciación mensual'),
  (55, 5, 'procesos', 'Procesos de activos', 'af-cierre', 'Cierre de activos'),
  (56, 5, 'reportes', 'Reportes y gráficas', 'af-inventario', 'Inventario de activos'),
  (57, 5, 'reportes', 'Reportes y gráficas', 'af-dep-acumulada', 'Depreciación acumulada'),
  (58, 5, 'reportes', 'Reportes y gráficas', 'af-por-ubicacion', 'Activos por ubicación'),
  (59, 5, 'reportes', 'Reportes y gráficas', 'af-responsabilidad', 'Activos bajo responsabilidad'),
  (60, 4, 'catalogos', 'Personal', 'nom-personas', 'Catálogo de personas'),
  (61, 4, 'catalogos', 'Personal', 'nom-consulta-personas', 'Consulta de personas'),
  (62, 4, 'catalogos', 'Personal', 'nom-consulta-empleados', 'Consulta de Empleados'),
  (63, 4, 'catalogos', 'Parámetros Nóminas', 'nom-tipos-planilla', 'Tipos de planillas'),
  (64, 4, 'catalogos', 'Parámetros Nóminas', 'nom-tipos-empleado', 'Tipos de empleados'),
  (65, 4, 'catalogos', 'Parámetros Nóminas', 'nom-cargos', 'Cargos de empleados'),
  (66, 4, 'catalogos', 'Parámetros Nóminas', 'nom-turnos', 'Turnos de trabajo'),
  (67, 4, 'catalogos', 'Parámetros Nóminas', 'nom-tipos-descuento', 'Tipos de descuentos'),
  (68, 4, 'catalogos', 'Parámetros Nóminas', 'nom-tipos-prestamo', 'Tipos de préstamos'),
  (69, 4, 'catalogos', 'Parámetros Nóminas', 'nom-tipos-bonificacion', 'Tipos de bonificaciones'),
  (70, 4, 'catalogos', 'Parámetros Nóminas', 'nom-operaciones-liquidacion', 'Operaciones para liquidaciones'),
  (71, 4, 'catalogos', 'Parámetros Nóminas', 'nom-feriados', 'Días feriados y no hábiles'),
  (72, 4, 'registros', 'Departamento técnico', 'nom-comisiones-ot', 'Comisiones por órdenes de trabajo'),
  (73, 13, 'catalogos', 'Recursos del hospital', 'ceye-paquetes', 'Paquetes de esterilización'),
  (74, 13, 'catalogos', 'Recursos del hospital', 'hos-paquetes-sala', 'Paquetes de sala'),
  (75, 13, 'catalogos', 'Recursos del hospital', 'hos-dispositivos', 'Catálogo de dispositivos')
) as v(n, codigo, grupo, subgrupo, clave, nombre)
join public.modulos_sistema m on m.codigo = v.codigo and m.modulo_mayor_id is null
where not exists (select 1 from public.opciones_sistema o where o.modulo_id = m.id and o.clave = v.clave);

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('reversar_facturas_sat', 'carga_sat_tx_cuenta', 'parametros_carga_de', 'generar_disponibilidad', 'sintetizar_disponibilidad', 'liquidar_cajas', 'diagnostico_inventario_total') loop
    execute format('revoke execute on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Script 690 aplicado: ' || (select count(*) from public.opciones_sistema) || ' opciones en Roles módulos' as resultado;
