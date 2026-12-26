-- 653 · Avance y resultado de la réplica de la organización 4 en la empresa 1-01 (script 652). Solo consulta: se puede ejecutar cuantas veces se quiera.
--   Estado TERMINADO y Resultado CUADRA: ya está todo. Si dice EN PROCESO, vuelve a ejecutarlo en unos minutos.
--   «No se copia» explica lo excluido; «Tabla» muestra, por tabla, cuánto había, cuánto se agregó y cuánto hay.
--
-- Para ver a qué registro de la empresa 1 corresponde cada uno de la 4 (por ejemplo, las compras que cambiaron de número):
--   select origen, destino, accion, motivo, clave_original, clave_nueva from replica_empresas.mapa where tabla = 'compras' and clave_nueva is not null;
-- Para ver los enlazados que en la empresa 1 tienen otro nombre:
--   select tabla, clave_original, motivo from replica_empresas.mapa where accion = 'ENLAZADA' and motivo like '%otro nombre%' order by tabla;
select dato, valor from replica_empresas.avance();
