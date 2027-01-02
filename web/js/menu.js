// Estructura del CRM: módulos × grupos de menú (los 6 de GRUPOS, o los propios del módulo en "grupos").
// Cada opción se irá conectando a sus tablas de Supabase.
window.GRUPOS = [
  { id: 'catalogos', nombre: 'Catálogos', icono: 'ti-list' },
  { id: 'registros', nombre: 'Registros', icono: 'ti-edit' },
  { id: 'mantenimientos', nombre: 'Mantenimientos', icono: 'ti-tool' },
  { id: 'procesos', nombre: 'Procesos', icono: 'ti-settings-automation' },
  { id: 'reportes', nombre: 'Reportes y gráficas', icono: 'ti-chart-bar' },
  { id: 'ayuda', nombre: 'Ayuda', icono: 'ti-help' }
];

// Subgrupos desplegables de Catálogos. Los comunes (usuarios, módulos, geografía y organizaciones) solo
// aparecen en el módulo con "comunes: true" (Administración); cada módulo agrega los suyos en
// "subgrupos.catalogos". "separador: true" dibuja una línea
// debajo de la opción. Una opción con "subgrupo" y "pantallas" es un subgrupo anidado.
window.CATALOGOS_COMUNES = [
  {
    subgrupo: 'Usuarios',
    icono: 'ti-users',
    pantallas: [
      { id: 'usuarios', nombre: 'Usuarios', icono: 'ti-user-cog', descripcion: 'Usuarios del sistema por organización y localidad, con su rol y datos generales.' },
      { id: 'generar-usuario', nombre: 'Generar clave', icono: 'ti-key', descripcion: 'Crea el usuario (iniciales de los nombres + primer apellido) y una clave nueva para entrar al sistema.' }
    ]
  },
  {
    subgrupo: 'Módulos',
    icono: 'ti-apps',
    pantallas: [
      { id: 'modulos', nombre: 'Módulos', icono: 'ti-apps', descripcion: 'Módulos principales del sistema y sus sub-módulos.' },
      { id: 'roles-modulos', nombre: 'Roles módulos', icono: 'ti-shield-lock', descripcion: 'Roles funcionales, usuarios asignados y accesos a cada pantalla.' }
    ]
  },
  {
    subgrupo: 'Parámetros',
    icono: 'ti-adjustments',
    pantallas: [
      { id: 'geografia', nombre: 'Geografía', icono: 'ti-world', descripcion: 'Países, estados o departamentos y ciudades o municipios.' },
      { id: 'organizaciones', nombre: 'Organizaciones', icono: 'ti-building', descripcion: 'Organizaciones, sus localidades y las sucursales de cada una.' },
      { id: 'acceso-sistemas', nombre: 'Acceso Sistemas', icono: 'ti-lock-access', soloGlobal: true, descripcion: 'Módulos a los que tiene acceso cada organización y localidad. Solo el Super Administrador Global.' }
    ]
  }
];

window.MODULOS = [
  {
    id: 'administracion',
    corto: 'Administración',
    color: 'pizarra',
    nombre: 'Administración',
    icono: 'ti-briefcase',
    descripcion: 'Usuarios, módulos, parámetros, tickets, solicitudes, órdenes de compra y contratos.',
    comunes: true,
    // Tickets va como grupo propio, después de Catálogos y antes de Registros.
    grupos: [window.GRUPOS[0], { id: 'tickets', nombre: 'Tickets', icono: 'ti-ticket' }, ...window.GRUPOS.slice(1)],
    subgrupos: {
      // «plano»: sus pantallas van sueltas al inicio del grupo, sin título de subgrupo.
      registros: [
        { subgrupo: 'Personas', plano: true, icono: 'ti-id', pantallas: [
          { id: 'datos-personas', nombre: 'Datos Personas', icono: 'ti-id', descripcion: 'Ficha general de datos de una persona (empleado, cliente, paciente, proveedor o médico): generales, identificación con DPI validado, dirección, teléfonos, información laboral, crédito y contactos. La usan otras pantallas.' },
          { id: 'consulta-personas', nombre: 'Consulta Personas', icono: 'ti-users', descripcion: 'Resumen de las personas de la organización por tipo, estado, documento y empresa, con búsqueda, posibles duplicados, clientes asociados y reporte en Excel.' },
          { id: 'contratos', nombre: 'Contratos', icono: 'ti-file-text', descripcion: 'Contratos de la empresa con su vigencia, valor, renovación y responsable; avisa los que están por vencer.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Controles', icono: 'ti-shield-check', pantallas: [
          { id: 'niveles-aprobacion', nombre: 'Niveles de aprobación', icono: 'ti-stairs-up', descripcion: 'Quién aprueba las órdenes de compra y las solicitudes de cheque según su monto, documentos por aprobar y su historial.' },
          { id: 'parametros-administrativos', nombre: 'Parámetros administrativos', icono: 'ti-adjustments', descripcion: 'Personas de la empresa, plazos de aviso, aprobación y cierre, y el responsable de cada cierre de mes.' }
        ] }
      ],
      procesos: [
        {
          subgrupo: 'Procesos',
          icono: 'ti-settings-automation',
          pantallas: [
            { id: 'backup', nombre: 'Backup', icono: 'ti-database-export', descripcion: 'Respaldo de la información por organización y localidad en un archivo, en la carpeta o ruta indicada.' },
            { id: 'cierre-administrativo', nombre: 'Cierre administrativo', icono: 'ti-lock-check', descripcion: 'Los 12 meses con el cierre de cada módulo y lo que falta: pólizas, conciliaciones, órdenes y cheques; deja constancia del cierre.' },
            { id: 'depuracion-empresas', nombre: 'Depuración de empresas', icono: 'ti-building-off', soloGlobal: true, descripcion: 'Empresas sin operaciones desde una fecha: su último movimiento, lo que tienen registrado y si se eliminan o se conservan. Solo el Super Administrador Global.' }
          ]
        }
      ],
      reportes: [
        {
          subgrupo: 'Reportes',
          icono: 'ti-report',
          pantallas: [
            { id: 'reporte-organizaciones', nombre: 'Organizaciones y localidades', icono: 'ti-building', descripcion: 'Organizaciones con sus localidades: datos fiscales, venta de productos, ubicación y estado.' },
            { id: 'reporte-modulos', nombre: 'Módulos y sub módulos', icono: 'ti-apps', descripcion: 'Módulos, sub módulos y opciones del sistema con los usuarios que tienen acceso.' },
            { id: 'reporte-roles', nombre: 'Roles módulos', icono: 'ti-shield-lock', descripcion: 'Roles con sus usuarios asignados y las opciones y permisos que dan.' },
            { id: 'reporte-usuarios', nombre: 'Listado de usuarios', icono: 'ti-users', descripcion: 'Usuarios por organización y localidad con su rol, roles funcionales y estado.' }
          ]
        }
      ],
      tickets: [
        {
          subgrupo: 'Tickets',
          icono: 'ti-ticket',
          pantallas: [
            { id: 'tickets-generacion', nombre: 'Generación', icono: 'ti-ticket', descripcion: 'Creación de tickets de solicitud o soporte.' },
            { id: 'tickets-asignacion', nombre: 'Asignación', icono: 'ti-user-check', descripcion: 'Asignación de cada ticket a su responsable.' },
            { id: 'tickets-seguimiento', nombre: 'Seguimiento', icono: 'ti-progress-check', descripcion: 'Estado y avance de los tickets hasta su cierre.' },
            { id: 'tickets-cierre', nombre: 'Cierre', icono: 'ti-circle-check', descripcion: 'Cierre de los tickets resueltos.' },
            { id: 'tickets-visualizacion', nombre: 'Visualización General', icono: 'ti-layout-dashboard', descripcion: 'Todos los tickets con su asignación y tiempo transcurrido, ordenados por la columna que elijas.' }
          ]
        }
      ]
    },
    opciones: {
      registros: ['Solicitudes', 'Órdenes de compra'],
      procesos: ['Aprobaciones'],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'contabilidad',
    corto: 'Contabilidad',
    color: 'azul',
    nombre: 'Contabilidad y presupuesto',
    icono: 'ti-calculator',
    descripcion: 'Plan de cuentas, partidas, presupuesto y estados financieros.',
    subgrupos: {
      procesos: [
        {
          subgrupo: 'Revisión Preliminar',
          icono: 'ti-checklist',
          pantallas: [
            { id: 'con-revision-cierre', nombre: 'Revisión previa al cierre', icono: 'ti-checklist', descripcion: 'Semáforo del mes: partidas descuadradas o sin aprobar, cuentas que agrupan con movimiento, documentos sin contabilizar, automáticas y reversiones pendientes. PDF y Excel.' },
            { id: 'con-auditoria', nombre: 'Auditoría y revisión interna', icono: 'ti-shield-search', destacado: true, descripcion: 'Qué se modificó o eliminó, quién y con qué valor antes y después; y 13 pruebas de errores y riesgos: documentos repetidos, saltos de numeración, descuadres, crédito excedido y existencias negativas.' },
            { id: 'con-mayorizacion', nombre: 'Mayorización y validación', icono: 'ti-scale', descripcion: 'Valida mes por mes el cuadre, los totales contra sus líneas y las cuentas usadas; recalcula los totales de los meses abiertos.' },
            { id: 'con-automaticas', nombre: 'Recurrentes y amortizaciones', icono: 'ti-repeat', descripcion: 'Genera aprobadas las partidas recurrentes y la cuota del mes de provisiones y diferidos, una sola vez por mes.' },
            { id: 'con-diferencial', nombre: 'Diferencial cambiario', icono: 'ti-currency-dollar', descripcion: 'Revalúa las cuentas bancarias en moneda extranjera al tipo de cambio de cierre y registra la partida PDC.' },
            { id: 'con-reversion', nombre: 'Reversión de provisiones', icono: 'ti-arrow-back-up', descripcion: 'Revierte el primer día del mes siguiente las provisiones y estimaciones (PPR y PEV) con una partida PRV.' }
          ]
        },
        {
          subgrupo: 'Generación de Cierres',
          icono: 'ti-lock-check',
          pantallas: [
            {
              subgrupo: 'Cierres',
              icono: 'ti-lock',
              abierto: true,
              separador: true,
              pantallas: [
                { id: 'con-cierre-preliminar', nombre: 'Cierre Preliminar', etiqueta: 'Preliminar', icono: 'ti-lock-open', descripcion: 'Elige el mes y el módulo y genera, por transacción, la póliza que integra los documentos del mes aún sin partida; se reversa mientras el mes no tenga cierre definitivo.' },
                { id: 'cierre-de-mes', nombre: 'Cierre Mensual', etiqueta: 'Mensual', icono: 'ti-calendar-check', descripcion: 'Cierra o reabre cada mes de la empresa; con el mes cerrado sus partidas ya no se modifican.' },
                { id: 'con-cierre-anual', nombre: 'Cierre Anual Fiscal', etiqueta: 'Anual Fiscal', icono: 'ti-lock-check', descripcion: 'Revisión del ejercicio, partida de cierre de resultados, reserva legal 5 % y traslado a utilidades, cierre (PCE) y apertura del año siguiente (PA); reapertura con motivo.' }
              ]
            },
            {
              subgrupo: 'Integraciones',
              icono: 'ti-arrows-join',
              abierto: true,
              pantallas: [
                { id: 'con-int-cuenta', nombre: 'Integración por cuenta', etiqueta: 'Por cuenta', icono: 'ti-list-numbers', descripcion: 'Partidas del período donde aparece una cuenta, con saldo anterior, debe, haber y saldo actual; PDF y Excel.' },
                { id: 'con-int-movimientos', nombre: 'Integración de movimientos contables', etiqueta: 'Movimientos contables', icono: 'ti-list-details', descripcion: 'Detalle por documento (cheques, depósitos, notas, compras, facturas, recibos, cajas, pólizas…) de una cuenta, con los módulos a desglosar; PDF y Excel.' },
                { id: 'con-int-centro', nombre: 'Integración de movimientos por centro de costo', etiqueta: 'Movimientos por centro de costo', icono: 'ti-sitemap', descripcion: 'Detalle por documento de un centro de costo, agrupado por cuenta con saldo anterior y total; PDF y Excel.' }
              ]
            }
          ]
        },
        {
          subgrupo: 'Integraciones contables',
          icono: 'ti-arrows-join',
          pantallas: [
            { id: 'con-integraciones', nombre: 'Integraciones contables', icono: 'ti-arrows-join', descripcion: 'Saldo contable de cada cuenta de control contra su auxiliar (bancos, CxC, CxP, inventario, IVA, sueldos), resumido o detallado por cuenta. PDF y Excel.' },
            { id: 'con-analisis-cuenta', nombre: 'Análisis de cuenta', icono: 'ti-zoom-money', descripcion: 'Integración analítica de una cuenta: saldo inicial, movimientos por mes, centro de costo, tipo, subcuenta o concepto y saldo final.' }
          ]
        }
      ],
      registros: [
        {
          subgrupo: 'Partidas',
          icono: 'ti-notebook',
          pantallas: [
            { id: 'partidas-contables', nombre: 'Partidas contables', icono: 'ti-file-invoice', descripcion: 'Pólizas de cada organización y localidad: encabezado, detalle de cuentas, aprobación y cierre definitivo.' },
            { id: 'consulta-de-partidas', nombre: 'Consulta de Partidas', icono: 'ti-file-search', descripcion: 'Resumen de las partidas de la empresa por tipo, clasificación, fechas y estado (por aprobar, aprobadas, definitivas, anuladas, descuadradas), con su detalle contable y los documentos que las generaron.', separador: true }
          ]
        },
        {
          subgrupo: 'Presupuestos',
          icono: 'ti-report-money',
          pantallas: [
            { id: 'presupuesto', nombre: 'Presupuesto', icono: 'ti-chart-bar', descripcion: 'Presupuestos por organización y localidad: tipo, frecuencia, período, estado y rubros con lo presupuestado y lo ejecutado.' }
          ]
        },
        {
          subgrupo: 'Proyectos',
          icono: 'ti-crane',
          pantallas: [
            { id: 'con-proyectos', nombre: 'Proyectos y costos por fase', icono: 'ti-crane', destacado: true, descripcion: 'Presupuesto y costo por fase y rubro, compromisos, órdenes de cambio, cobros por avance con retención, obra en proceso y seguros de subcontratistas.' }
          ]
        },
        {
          subgrupo: 'Automáticas',
          icono: 'ti-repeat',
          pantallas: [
            { id: 'con-recurrentes', nombre: 'Partidas recurrentes', icono: 'ti-repeat', descripcion: 'Plantillas de partidas que se repiten cada mes (alquileres, cuotas, servicios) con su vigencia y sus líneas.' },
            { id: 'con-diferidos', nombre: 'Provisiones y diferidos', icono: 'ti-hourglass', descripcion: 'Gastos pagados por anticipado, provisiones, ingresos diferidos y amortizaciones con su monto, cuotas y saldo por aplicar.' },
            { id: 'con-intercompania', nombre: 'Cuentas intercompañía', icono: 'ti-arrows-left-right', descripcion: 'Pares de cuentas recíprocas entre localidades de la organización con su conciliación a una fecha.' }
          ]
        }
      ],
      catalogos: [
        {
          subgrupo: 'Parámetros',
          icono: 'ti-adjustments',
          pantallas: [
            { id: 'parametros', nombre: 'Parámetros generales', icono: 'ti-settings', descripcion: 'Parámetros de tiempo, impuestos, nómina, retenciones, cuentas de estados financieros y firmantes de cada localidad.' },
            { id: 'monedas-y-tipos-de-cambio', nombre: 'Tipos de cambio', icono: 'ti-currency-dollar', descripcion: 'Monedas que maneja el sistema y su tipo de cambio por fecha.' }
          ]
        },
        {
          subgrupo: 'Cuentas y CC',
          icono: 'ti-sitemap',
          pantallas: [
            { id: 'tipos-cuenta', nombre: 'Tipos de cuentas', icono: 'ti-tags', descripcion: 'Naturaleza de cada tipo de cuenta y su efecto en el resultado del ejercicio.' },
            { id: 'cuentas', nombre: 'Cuentas contables', icono: 'ti-list-tree', descripcion: 'Catálogo de cuentas por organización, localidad y versión: cuenta principal, subcuentas y sus niveles.' },
            { id: 'centros-costo', nombre: 'Centros de costos', icono: 'ti-hierarchy-2', descripcion: 'Centros de costo por organización, en niveles.' },
            { id: 'tipos-de-partida', nombre: 'Tipos de partida', icono: 'ti-file-invoice', descripcion: 'Clasificación de las partidas contables (diario, ajuste, cierre…).' },
            { id: 'rubros-presupuesto', nombre: 'Rubros de presupuesto', icono: 'ti-report-money', descripcion: 'Rubros que se presupuestan: ingresos, personal, gastos financieros y administrativos, impuestos e inversiones.' }
          ]
        },
        {
          subgrupo: 'Cierre contable',
          icono: 'ti-lock-square',
          pantallas: [
            { id: 'con-ejercicios', nombre: 'Ejercicios y períodos contables', icono: 'ti-calendar-stats', descripcion: 'Cada ejercicio con el estado de sus doce meses, partidas, resultado y quién lo cerró.' },
            { id: 'con-cuentas-integracion', nombre: 'Cuentas de integración', icono: 'ti-plug-connected', descripcion: 'Cuenta de control de cada auxiliar (CxC, CxP, inventario, IVA, retenciones, nómina, activos, diferencial cambiario).' },
            { id: 'con-cuentas-cierre', nombre: 'Cuentas de cierre', icono: 'ti-lock-square', descripcion: 'Resultado del ejercicio, utilidades y pérdidas acumuladas y reserva legal que usa el cierre anual.' },
            { id: 'con-libros-sat', nombre: 'Libros autorizados SAT', icono: 'ti-books', descripcion: 'Libros habilitados por la SAT con su resolución, forma y folios autorizados, usados y disponibles.' }
          ]
        },
        {
          subgrupo: 'Objetos contables',
          icono: 'ti-box',
          pantallas: [
            { id: 'objetos-definicion', nombre: 'Definición de objetos', icono: 'ti-category', descripcion: 'Objetos contables de cada organización y localidad con sus cuentas y transacciones.' },
            { id: 'objetos-transacciones', nombre: 'Transacciones', icono: 'ti-arrows-exchange', descripcion: 'Plantillas de partida con sus cuentas, debe o haber, operación y centro de costo.' },
            { id: 'con-transacciones-modulo', nombre: 'Transacciones por módulo', icono: 'ti-arrows-exchange', descripcion: 'Agrupa las transacciones contables de la empresa por módulo (ventas, compras, inventarios, caja y bancos, nóminas…); la asignación inicial sale de su descripción y se cambia a mano.' }
          ]
        },
        {
          subgrupo: 'Replicación',
          icono: 'ti-copy',
          pantallas: [
            { id: 'replicacion-empresa', nombre: 'Empresa y parámetros', icono: 'ti-building-cog', descripcion: 'Replica la empresa y sus parámetros generales en otra organización o localidad.' },
            { id: 'replicacion-nomenclatura', nombre: 'Nomenclatura', icono: 'ti-list-tree', descripcion: 'Replica el catálogo de cuentas contables en otra organización o localidad.' },
            { id: 'replicacion-centros', nombre: 'Centros de costos', icono: 'ti-hierarchy-2', descripcion: 'Replica la estructura de centros de costo en otra organización o localidad.' }
          ]
        }
      ]
    },
    opciones: {
      registros: [],
      mantenimientos: ['Empresas', 'Parámetros contables'],
      procesos: [],
      reportes: [],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'caja-bancos',
    corto: 'Caja y Bancos',
    color: 'indigo',
    nombre: 'Caja y bancos',
    icono: 'ti-building-bank',
    descripcion: 'Bancos, cheques y cajas de cada organización y localidad.',
    grupos: [
      { id: 'bancos', nombre: 'Bancos', icono: 'ti-building-bank' },
      { id: 'cheques', nombre: 'Cheques', icono: 'ti-writing' },
      { id: 'cajas', nombre: 'Cajas', icono: 'ti-cash-register' },
      { id: 'procesos', nombre: 'Procesos', icono: 'ti-settings-automation' },
      { id: 'reportes', nombre: 'Reportes', icono: 'ti-chart-bar' },
      { id: 'ayuda', nombre: 'Ayuda', icono: 'ti-help' }
    ],
    subgrupos: {
      bancos: [
        {
          subgrupo: 'Bancos',
          icono: 'ti-building-bank',
          pantallas: [
            { id: 'cuentas-bancarias', nombre: 'Cuentas bancarias', icono: 'ti-building-bank', descripcion: 'Bancos del sistema y cuentas bancarias de cada organización y localidad.', separador: true },
            { id: 'depositos', nombre: 'Depósitos multimoneda', icono: 'ti-cash-banknote', descripcion: 'Depósitos en cualquier moneda con sus facturas, recibos y detalle contable.' },
            { id: 'consulta-de-depositos', nombre: 'Consulta de Depósitos Monetarios', icono: 'ti-file-search', descripcion: 'Resumen de los depósitos de la empresa por cuenta, cliente, fechas y estado (vigentes, anulados, conciliados, sin partida), con su detalle contable y sus facturas y recibos.', separador: true },
            { id: 'notas-credito', nombre: 'Notas de crédito / transferencias', icono: 'ti-file-plus', descripcion: 'Notas de crédito y transferencias recibidas.' },
            { id: 'notas-debito', nombre: 'Notas de débito / transferencias', icono: 'ti-file-minus', descripcion: 'Notas de débito y transferencias enviadas a proveedores.' },
            { id: 'consulta-de-notas', nombre: 'Consulta de Notas', icono: 'ti-file-search', descripcion: 'Resumen de las notas de crédito y débito de la empresa por cuenta, tipo, cliente o proveedor, fechas y estado, con su detalle contable y sus documentos.', separador: true },
            { id: 'conciliacion-bancaria', nombre: 'Conciliación bancaria', icono: 'ti-scale', descripcion: 'Conciliación mensual de cada cuenta bancaria con el saldo del banco y el contable.' },
            { id: 'disponibilidad-bancaria', nombre: 'Disponibilidad bancaria', icono: 'ti-chart-line', descripcion: 'Proceso: disponibilidad de un banco o todos, una cuenta o todas, a una fecha; cada generación se guarda con su correlativo, usuario y fecha y hora.' },
            { id: 'consulta-de-disponibilidad', nombre: 'Consulta de Disponibilidad', icono: 'ti-file-search', descripcion: 'Histórico de las disponibilidades generadas: correlativo, fecha de corte, usuario y fecha y hora, con el detalle de cada una en PDF y Excel.', separador: true },
            { id: 'disponibilidad-integrada', nombre: 'Disponibilidad integrada', icono: 'ti-chart-pie', descripcion: 'Disponibilidad consolidada de todas las cuentas de la organización, en quetzales.' }
          ]
        }
      ],
      cheques: [
        {
          subgrupo: 'Cheques',
          icono: 'ti-writing',
          pantallas: [
            { id: 'solicitud-de-cheques', nombre: 'Solicitud de cheques', icono: 'ti-file-dollar', descripcion: 'Requisición de cheques: beneficiario, monto y motivo del pago, con su aprobación y seguimiento hasta la emisión.', separador: true },
            { id: 'emision-de-cheques', nombre: 'Emisión de cheques', icono: 'ti-writing', descripcion: 'Cheques de cada cuenta bancaria con el número de su chequera, beneficiario, detalle contable, facturas pagadas e impresión.' },
            { id: 'consulta-de-cheques', nombre: 'Consulta de Cheques', icono: 'ti-file-search', descripcion: 'Resumen de los cheques de la empresa por cuenta, beneficiario, fechas y estado (vigentes, anulados, conciliados, sin partida), con su detalle contable y las compras que liquidó.', separador: true },
            { id: 'chequeras', nombre: 'Chequeras', icono: 'ti-notebook', descripcion: 'Talonarios de cada cuenta bancaria: numeración, cheques usados, anulados y disponibles, números sin registro y cambio de la chequera en uso.', separador: true },
            { id: 'generacion-cheques', nombre: 'Generación cheques', icono: 'ti-files', descripcion: 'Cheques automáticos de las facturas y recibos de compra pendientes de pago, uno por proveedor o por factura.' },
            { id: 'generacion-transferencias', nombre: 'Generación transferencias', icono: 'ti-arrows-exchange', descripcion: 'Transferencias bancarias automáticas a los proveedores por sus facturas pendientes, con el lote para el banco.', separador: true },
            { id: 'facturas-de-compra', nombre: 'Facturas de compra por pagar', icono: 'ti-file-invoice', descripcion: 'Facturas y recibos de compra: proveedor, importe, bonificaciones, notas, forma de pago y detalle contable.' }
          ]
        }
      ],
      cajas: [
        {
          subgrupo: 'Cajas',
          icono: 'ti-cash-register',
          pantallas: [
            { id: 'definicion-cajas', nombre: 'Definición de Cajas', icono: 'ti-settings', descripcion: 'Cajas de la empresa: tipo de movimiento, transacción, cuenta principal, monto asignado, usuario que liquida, vinculación de cuentas para la carga masiva y tipos de gasto con su cuenta.', separador: true },
            { id: 'cajas-chicas', nombre: 'Cajas chicas', icono: 'ti-cash-register', descripcion: 'Selección de la caja a operar y su administración: subcajas por mes, anticipo, adelanto y liquidación, documentos con su desglose fiscal, detalle contable y póliza.' },
            { id: 'liquidacion-cajas-chicas', nombre: 'Liquidación de Cajas Chicas', icono: 'ti-file-check', descripcion: 'Subcajas por liquidar de una caja o de todas, con su anticipo y adelanto; se liquidan con una nota o un cheque y generan su póliza.' },
            { id: 'arqueo-de-caja', nombre: 'Arqueo de caja', icono: 'ti-zoom-money', descripcion: 'Conteo del efectivo por billetes y monedas, documentos sin liquidar y vales contra el fondo de la caja; muestra el sobrante o faltante e imprime el acta.' }
          ]
        }
      ],
      procesos: [
        {
          subgrupo: 'Procesos',
          icono: 'ti-settings-automation',
          pantallas: [
            { id: 'boletas-pago-proveedores', nombre: 'Boletas de Pago a Proveedores', icono: 'ti-receipt-2', descripcion: 'Registro de las boletas de pago del banco arrastrando sus PDF o fotografías: proveedores y facturas pagadas, documento adjunto, contabilización automática y cuadre con el estado de cuenta.' },
            { id: 'carga-estado-cuenta', nombre: 'Carga Estado de Cuenta Bancario', icono: 'ti-file-spreadsheet', descripcion: 'Carga del estado de cuenta del banco (Excel o CSV) por cuenta y mes: cruce con depósitos, cheques y notas, registro de cargos y abonos del banco y saldo para la conciliación.' },
            { id: 'cierre-mensual-bancos', nombre: 'Cierre mensual', icono: 'ti-lock', descripcion: 'Revisión y cierre del mes de todas las cuentas bancarias: guarda los saldos y bloquea los documentos de ese mes.' }
          ]
        }
      ],
      reportes: [
        {
          subgrupo: 'Reportes',
          icono: 'ti-report',
          pantallas: [
            { id: 'reporte-boletas-pago', nombre: 'Reporte de Boletas de Pago', icono: 'ti-report', descripcion: 'Todas las boletas de pago cargadas con su estado: cargada, registrada, verificada, aplicada en cuentas por pagar, contabilizada y cerrada, con usuario y fecha y hora de cada paso. PDF y Excel.' }
          ]
        }
      ]
    },
    opciones: {
      cheques: ['Anulación de cheques', 'Cheques en circulación'],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'facturacion',
    corto: 'Facturación/Ventas',
    color: 'verde',
    nombre: 'Facturación y ventas',
    icono: 'ti-receipt',
    descripcion: 'Clientes, cotizaciones, facturas y cuentas por cobrar.',
    subgrupos: {
      procesos: [
        {
          subgrupo: 'Procesos',
          icono: 'ti-settings-automation',
          abierto: true,
          pantallas: [
            {
              subgrupo: 'Ventas Inteligentes',
              icono: 'ti-sparkles',
              abierto: true,
              pantallas: [
                { id: 'generar-ventas', nombre: 'Generar Ventas', icono: 'ti-sparkles', destacado: true, descripcion: 'Venta guiada por cliente, también por voz: productos con su precio, existencia y lo que más compra; estados generada, confirmada, factura preliminar, facturada o eliminada, y traslado a la factura.' },
                { id: 'cotizaciones-venta', nombre: 'Cotizaciones y pedidos pendientes', icono: 'ti-file-text', destacado: true, descripcion: 'Cotizaciones con vigencia, seguimiento, formato en PDF y paso a venta; y lo pedido por los clientes contra la existencia.' },
                { id: 'consulta-ventas', nombre: 'Consulta de Ventas', icono: 'ti-file-search', destacado: true, descripcion: 'Ventas inteligentes por organización, localidad, fechas, cliente y estado, con sus totales, productos y factura. PDF y Excel.' },
                { id: 'ganancia-neta', nombre: 'Cálculo de la ganancia neta', icono: 'ti-coins', destacado: true, descripcion: 'Ganancia neta por cliente, producto o factura, separando equipos, accesorios, repuestos y servicios: IVA, costo, bonificación y comisión, gastos de la empresa e ISR, con impuestos, registro de OT y pendientes. PDF y Excel.' },
                { id: 'analisis-ventas', nombre: 'Análisis de Ventas', icono: 'ti-chart-histogram', destacado: true, descripcion: 'Productos vendidos con su costo, el costo con gastos administrativos y operativos, cantidad, costo promedio, precio y ganancia; por mes, cliente y vendedor, precios, presupuesto, venta prevista e inteligencia de negocios. PDF y Excel.' }
              ]
            },
            { id: 'carga-facturas-sat', nombre: 'Carga Facturas SAT', icono: 'ti-file-import', descripcion: 'Carga del archivo de facturas de la SAT (.xls, .xlsx o .csv) con su clasificación y cuenta contable, y generación de las compras o de los documentos de caja chica.' },
            { id: 'carga-xml-fel', nombre: 'Carga XML FEL', icono: 'ti-file-code', descripcion: 'Carga de los XML de las facturas electrónicas (FEL), sueltos o en un .zip: valida certificación, NIT de la empresa, repetidas, anulaciones y totales, muestra el detalle de productos y las guarda en la misma carga de facturas SAT.' },
            { id: 'operaciones-sat-ventas', nombre: 'Operaciones SAT', icono: 'ti-building-bank', descripcion: 'Facturas, notas (ajustes) y retenciones del mes con su estado FEL ante la SAT, resumen por tipo de DTE. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Cuentas x Cobrar',
          icono: 'ti-report-money',
          pantallas: [
            { id: 'cxc-mensual', nombre: 'Consolidado CXC mensual', icono: 'ti-calendar-month', descripcion: 'Cuentas por cobrar de un mes de todas las ventas: cliente, tipo de fecha, saldo, tipo de cliente y días de mora.' },
            { id: 'cxc-general', nombre: 'Consolidado general', icono: 'ti-report-money', descripcion: 'Cuentas por cobrar de todas las ventas en un rango de fechas, con su valor y saldo en quetzales.' },
            { id: 'cxc-periodo', nombre: 'CXC por periodo', icono: 'ti-calendar-dollar', descripcion: 'Saldo de las ventas a una fecha, con resumen por cliente y estado de cuenta.' },
            { id: 'cxc-estado', nombre: 'Estado de cuenta clientes', icono: 'ti-file-invoice', descripcion: 'Estado de cuenta de uno o todos los clientes en un rango de fechas: saldo anterior, facturas, notas, retenciones, cobros, saldo final y antigüedad, en PDF o Excel.' },
            { id: 'cxc-antiguedad', nombre: 'Antigüedad de Saldos', icono: 'ti-hourglass', descripcion: 'Saldo de los clientes a una fecha por días de mora (vigente, 1-30, 31-60, 61-90 y 91 o más), detallado por factura o resumido por cliente. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Comisiones',
          icono: 'ti-percentage',
          pantallas: [
            { id: 'comisiones', nombre: 'Comisiones', icono: 'ti-percentage', descripcion: 'Comisión de cada vendedor sobre lo facturado o lo cobrado, sin IVA; registra la liquidación del período y su pago.' }
          ]
        }
      ],
      catalogos: [
        {
          subgrupo: 'Ventas',
          icono: 'ti-user-dollar',
          pantallas: [
            { id: 'clientes', nombre: 'Clientes', icono: 'ti-users', descripcion: 'Clientes de la empresa: documento (NIT, CUI…), contacto, vendedor, tipo de precio, entrega, crédito, ubicación y datos de exportación.' },
            { id: 'vendedores', nombre: 'Vendedores', icono: 'ti-user-dollar', descripcion: 'Vendedores de la empresa: contacto, comisiones (general, crédito y contado), siglas y usuario del sistema.' },
            { id: 'formas-de-pago', nombre: 'Formas de pago', icono: 'ti-credit-card', descripcion: 'Formas de pago que se aceptan en los recibos, comisión del banco, días para acreditarse y lo cobrado con cada una.' },
            { id: 'series-recibos', nombre: 'Series Recibos', icono: 'ti-list-numbers', descripcion: 'Series de los recibos, retenciones y exenciones: recibo inicial, serie principal, tipo y si se muestra en la lista.' },
            { id: 'correlativo-dte', nombre: 'Correlativo - DTE', icono: 'ti-123', descripcion: 'Correlativo interno de las facturas (FE) y de las notas de crédito (NC): el siguiente documento toma el número siguiente.' }
          ]
        },
        {
          subgrupo: 'Productos',
          icono: 'ti-package',
          pantallas: [
            { id: 'clasificaciones-y-tipos', nombre: 'Clasificaciones y tipos', icono: 'ti-category', descripcion: 'Clasificaciones de productos y servicios con su cuenta, y los tipos de productos de cada clasificación.' },
            { id: 'tipos-de-medida', nombre: 'Tipos de medida', icono: 'ti-ruler-measure', descripcion: 'Unidades de medida de los productos.' },
            { id: 'tipos-de-precio', nombre: 'Tipos de precio', icono: 'ti-currency-dollar', descripcion: 'Listas de precio: % de utilidad, % de descuento, factor y estado.' },
            { id: 'presentaciones-productos', nombre: 'Presentación productos', icono: 'ti-box', descripcion: 'Presentaciones en que vienen los productos.', separador: true },
            { id: 'productos-y-servicios', nombre: 'Productos y servicios', icono: 'ti-package', descripcion: 'Definición de artículos: clasificación y tipo, proveedor, presentación, medida, punto mínimo, costo, ubicación, bodega, precios e imagen.' },
            { id: 'armar-producto', nombre: 'Armar producto', icono: 'ti-puzzle', descripcion: 'Une varios productos del inventario en un producto nuevo: lo crea, saca los componentes de la bodega, ingresa el armado al costo de sus componentes y arma sus precios por tipo de precio.' },
            { id: 'precios-de-venta', nombre: 'Precios de venta', icono: 'ti-tags', descripcion: 'Precio de cada producto en cada tipo de precio: fecha, margen sobre el costo, precio sugerido, vigencia y lista de precios en PDF o Excel.' }
          ]
        }
      ],
      mantenimientos: [
        {
          subgrupo: 'Ventas',
          icono: 'ti-truck-delivery',
          pantallas: [
            { id: 'envios', nombre: 'Administración de envíos', icono: 'ti-truck', descripcion: 'Envíos de productos a un cliente: bodega, cliente, forma de pago, precios y productos con lote y vencimiento; impresión tipo factura o tipo envío.' },
            { id: 'contrasenas-cobros', nombre: 'Contraseñas de Cobro', icono: 'ti-key', descripcion: 'Recepción de facturas por el cliente: contraseña de cobro, días de crédito y fecha estimada de cobro de cada factura.' },
            { id: 'despachos', nombre: 'Despachos', icono: 'ti-package-export', descripcion: 'Facturas por despachar por fechas, cliente y estado; despacho de productos con guías, reportes de salida y envío, mensajero y entrega.' },
            { id: 'retenciones', nombre: 'Retenciones', icono: 'ti-receipt-tax', descripcion: 'Constancias de retención (IVA o ISR) recibidas del cliente y aplicadas a sus facturas.' },
            { id: 'exenciones', nombre: 'Exenciones', icono: 'ti-shield-check', descripcion: 'Constancias de exención del cliente aplicadas a sus facturas.' },
            { id: 'descuentos', nombre: 'Descuentos', icono: 'ti-discount-2', descripcion: 'Descuento máximo por cliente, vendedor, clasificación o producto, y los descuentos otorgados que lo exceden o no tienen regla.' }
          ]
        }
      ],
      registros: [
        {
          subgrupo: 'Facturas',
          icono: 'ti-file-invoice',
          pantallas: [
            { id: 'facturas-ventas', nombre: 'Facturas Ventas', icono: 'ti-file-invoice', descripcion: 'Factura electrónica (FEL, certificador COFIDI): cliente, venta y crédito, impuestos, productos con lote y vencimiento, detalle contable, inventario y pagos.' },
            { id: 'consulta-de-facturas', nombre: 'Consulta de Facturas', icono: 'ti-file-search', descripcion: 'Resumen de las facturas de venta por cliente, vendedor, forma de pago, fechas y estado (con saldo, pagadas, anuladas, sin certificar), con sus productos, detalle contable y pagos.' },
            { id: 'facturas-fel-anteriores', nombre: 'Facturas FEL anteriores', icono: 'ti-file-certificate', descripcion: 'Facturas FEL emitidas que se migraron de un sistema anterior (Consisav): encabezado del DTE con cliente, autorización, total, IVA, otros impuestos, estado y archivo de origen. Solo consulta, con reportes en PDF y Excel.' },
            { id: 'libro-ventas-anterior', nombre: 'Libro de ventas anterior', icono: 'ti-book', descripcion: 'Libro de ventas migrado de un sistema anterior (Consisav): resúmenes diarios por serie y tipo de documento, con sus documentos uno por uno y su partida contable. Solo consulta, con reportes en PDF y Excel.', separador: true },
            { id: 'envios-productos', nombre: 'Envíos de Productos', icono: 'ti-truck-delivery', descripcion: 'Envíos de productos a clientes: listado por fechas con estado (vigente, operado, anulado), moneda, valor y responsable; el envío con sus productos, impresión tipo factura o tipo envío y generación de la factura.' }
          ]
        },
        {
          subgrupo: 'Recibos',
          icono: 'ti-receipt-2',
          pantallas: [
            { id: 'recibos', nombre: 'Recibos', icono: 'ti-receipt-2', descripcion: 'Recibos de cobro: cliente, forma y tipo de pago, banco y documento, facturas que paga con su abono, retención, gastos administrativos, anulación e impresión (original o copia, con firma y sello digital).' },
            { id: 'consulta-de-recibos', nombre: 'Consulta de Recibos', icono: 'ti-file-search', descripcion: 'Resumen de los recibos de cobro por cliente, vendedor, forma de pago, fechas y estado (emitidos, liquidados, anulados), con las facturas que pagó cada uno.' },
            { id: 'documentos-liquidacion-facturas', nombre: 'Documentos de Liquidación de Facturas', icono: 'ti-file-dollar', descripcion: 'Cada pago de una factura con el documento que la liquidó: recibo, depósito o transferencia (cuenta bancaria, número, fecha y valor), abono y si quedó liquidada. Filtros por documento, cliente y factura, con reportes en PDF y Excel.', separador: true }
          ]
        },
        {
          subgrupo: 'Notas electrónicas',
          icono: 'ti-file-certificate',
          pantallas: [
            { id: 'notas-de-credito-electronicas', nombre: 'Notas de Crédito', icono: 'ti-file-minus', descripcion: 'Descuentos y devoluciones sobre una factura: bajan su saldo; la devolución regresa los productos a la bodega destino.' },
            { id: 'notas-de-debito-electronicas', nombre: 'Notas de Débito', icono: 'ti-file-plus', descripcion: 'Cargos adicionales sobre una factura (intereses, correcciones): suben su saldo.' },
            { id: 'notas-de-abono-electronicas', nombre: 'Notas de Abono', icono: 'ti-file-dollar', descripcion: 'Abonos sobre una factura (devoluciones o ajustes a favor del cliente): bajan su saldo.' },
            { id: 'consulta-de-notas', nombre: 'Consulta de Notas', icono: 'ti-file-search', descripcion: 'Resumen de las notas de crédito, débito o abono (según el tipo elegido) por cliente, vendedor, tipo de ajuste, fechas y estado, con sus productos, su detalle contable y su factura de referencia.', separador: true },
            { id: 'anulacion-de-documentos-dte', nombre: 'Anulación de Documentos DTE', icono: 'ti-file-x', descripcion: 'Anula una factura o una nota con su motivo, deja el registro de quién y cuándo, y puede duplicar la factura anulada.', separador: true }
          ]
        }
      ]
    },
    opciones: {
      catalogos: [],
      registros: ['Cotizaciones', 'Pedidos', 'Notas de crédito', 'Cobros'],
      mantenimientos: ['Listas de precios'],
      procesos: ['Anulación de documentos', 'Antigüedad de saldos'],
      reportes: [],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'compras',
    corto: 'Compras',
    color: 'cian',
    hereda: 'facturacion',
    nombre: 'Compras',
    icono: 'ti-shopping-cart',
    descripcion: 'Proveedores, órdenes de compra, facturas de compra y cuentas por pagar.',
    subgrupos: {
      procesos: [
        {
          subgrupo: 'Compras Inteligentes',
          icono: 'ti-sparkles',
          abierto: true,
          pantallas: [
            { id: 'analisis-compras', nombre: 'Análisis de Compras', icono: 'ti-chart-histogram', destacado: true, descripcion: 'Lo comprado a los proveedores con su costo sin IVA: productos con costo promedio, cambios de precio y ahorro posible, meses, proveedores, cuentas en que se gasta, pagos, presupuesto, reposición de inventario, órdenes e inteligencia de compras. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Procesos',
          icono: 'ti-settings-automation',
          pantallas: [
            { id: 'carga-facturas-sat', nombre: 'Carga Facturas SAT', icono: 'ti-file-import', descripcion: 'Carga del archivo de facturas de la SAT (.xls, .xlsx o .csv) con su clasificación y cuenta contable, y generación de las compras o de los documentos de caja chica.' },
            { id: 'carga-xml-fel', nombre: 'Carga XML FEL', icono: 'ti-file-code', descripcion: 'Carga de los XML de las facturas electrónicas (FEL), sueltos o en un .zip: valida certificación, NIT de la empresa, repetidas, anulaciones y totales, muestra el detalle de productos y las guarda en la misma carga de facturas SAT.' },
            { id: 'operaciones-sat-compras', nombre: 'Operaciones SAT', icono: 'ti-building-bank', descripcion: 'Compras, notas de proveedores (ajustes) y retenciones del mes, cruzadas con los DTE recibidos de la SAT. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Cuentas x Pagar',
          icono: 'ti-report-money',
          pantallas: [
            { id: 'cxp-mensual', nombre: 'Consolidado CXP mensual', icono: 'ti-calendar-month', descripcion: 'Cuentas por pagar de un mes: proveedor, tipo de fecha, saldo, tipo de proveedor y días de mora.' },
            { id: 'cxp-general', nombre: 'Consolidado general', icono: 'ti-report-money', descripcion: 'Cuentas por pagar en un rango de fechas, con su valor y saldo en quetzales.' },
            { id: 'cxp-periodo', nombre: 'CXP por periodo', icono: 'ti-calendar-dollar', descripcion: 'Saldo de las compras a una fecha, con resumen por proveedor y estado de cuenta.' },
            { id: 'cxp-estado', nombre: 'Estado de cuenta proveedores', icono: 'ti-file-invoice', descripcion: 'Estado de cuenta de uno o todos los proveedores en un rango de fechas: saldo anterior, compras, pagos, saldo final y antigüedad, en PDF o Excel.' },
            { id: 'cxp-antiguedad', nombre: 'Antigüedad de saldos', icono: 'ti-hourglass', descripcion: 'Saldo de los proveedores a una fecha por tramos de mora (por vencer, 1-30, 31-60, 61-90, 91-120, 121-180 y más de 180 días), de una empresa o de todas, con indicadores, alertas, detalle por proveedor, tipo o documento y consolidado general. Gráficas, PDF y Excel.' }
          ]
        }
      ],
      catalogos: [
        {
          // Generales (script 101): las 4 de productos son las mismas pantallas y tablas de Facturación.
          subgrupo: 'Generales',
          icono: 'ti-settings',
          pantallas: [
            { id: 'clasificaciones-compra', nombre: 'Clasificación compras', icono: 'ti-tags', descripcion: 'Clasificaciones fiscales de las compras: siglas, libro de compras y si aplica IVA.' },
            { id: 'tipos-documento-compra', nombre: 'Tipo documento', icono: 'ti-file-description', descripcion: 'Tipos de documento de las compras y cómo se calcula su IVA.', separador: true },
            { id: 'tipos-de-medida', nombre: 'Tipos de medida', icono: 'ti-ruler-measure', descripcion: 'Unidades de medida de los productos (las mismas de Facturación).' },
            { id: 'clasificaciones-y-tipos', nombre: 'Clasificación de productos', icono: 'ti-category', descripcion: 'Clasificaciones de productos y servicios con su cuenta, y los tipos de productos de cada clasificación.' },
            { id: 'presentaciones-productos', nombre: 'Presentaciones', icono: 'ti-box', descripcion: 'Presentaciones en que vienen los productos.' },
            { id: 'tipos-de-precio', nombre: 'Tipos de precios', icono: 'ti-currency-dollar', descripcion: 'Listas de precio: % de utilidad, % de descuento, factor y estado.' },
            { id: 'productos-y-servicios', nombre: 'Productos y servicios', icono: 'ti-package', descripcion: 'Definición de artículos (el mismo catálogo de Facturación): clasificación y tipo, proveedor, presentación, medida, punto mínimo, costo, ubicación, bodega, precios e imagen.', separador: true },
            { id: 'parametros-compras', nombre: 'Parámetros módulo', icono: 'ti-adjustments', descripcion: 'Encargados de compras, pedidos y facturación, quién recibe traslados, transacción principal de ventas y avisos por correo.' }
          ]
        },
        {
          subgrupo: 'Proveedores',
          icono: 'ti-truck',
          pantallas: [
            { id: 'proveedores', nombre: 'Proveedores', icono: 'ti-truck', descripcion: 'Proveedores de la empresa: datos fiscales y de contacto, tipo, régimen ISR, datos contables y datos de pago.' },
            { id: 'bodegas', nombre: 'Bodegas', icono: 'ti-building-warehouse', descripcion: 'Bodegas generales y sub-bodegas: permisos, encargado, tipo de precio y definiciones contables por bodega.' }
          ]
        },
        {
          subgrupo: 'Condiciones de compra',
          icono: 'ti-calendar-dollar',
          pantallas: [
            { id: 'compradores', nombre: 'Compradores', icono: 'ti-user-check', descripcion: 'Personas que elaboran órdenes de compra, con su límite por orden y lo que compró cada una.' },
            { id: 'condiciones-de-pago', nombre: 'Condiciones de pago', icono: 'ti-calendar-dollar', descripcion: 'Plazos, anticipo y pronto pago para las órdenes de compra, y el plazo que da cada proveedor.' }
          ]
        }
      ],
      registros: [
        {
          subgrupo: 'Compras',
          icono: 'ti-file-invoice',
          pantallas: [
            {
              subgrupo: 'Órdenes de compra',
              icono: 'ti-clipboard-list',
              pantallas: [
                { id: 'solicitudes-de-compra', nombre: 'Solicitudes de compra', icono: 'ti-file-plus', descripcion: 'Generación de órdenes de compra: proveedor, bodega, productos con su existencia y punto mínimo, cotizaciones y envío a autorización.' },
                { id: 'autorizaciones-de-compras', nombre: 'Autorizaciones compras', icono: 'ti-checklist', descripcion: 'Autorización de cada orden: cantidad aprobada por producto, aprobar, devolver o rechazar.' },
                { id: 'autorizar-ordenes', nombre: 'Aprobación órdenes', icono: 'ti-list-check', descripcion: 'Órdenes en espera de autorización, con su botón Ver.', separador: true },
                { id: 'ordenes-de-compra', nombre: 'Órdenes de compra', icono: 'ti-clipboard-list', descripcion: 'Ingresos de compras basados en órdenes: lote, vencimiento, aplicar inventario y generar la factura de compra.' },
                { id: 'consulta-de-ordenes', nombre: 'Consulta de Órdenes', icono: 'ti-file-search', descripcion: 'Órdenes de compra por proveedor, bodega, fechas y estado, con sus totales, lo recibido y por recibir, sus productos e ingresos. PDF y Excel.' },
                { id: 'recepcion-de-mercaderia', nombre: 'Recepción de mercadería', icono: 'ti-truck-delivery', descripcion: 'Órdenes por recibir, conteo con lector, lote y vencimiento, y lo que no se acepta con su motivo.' },
                { id: 'notas-de-credito-proveedores', nombre: 'Notas de crédito de proveedores', icono: 'ti-receipt-refund', descripcion: 'Reclamos por acreditar, notas de la SAT sin registrar y notas registradas de cada proveedor.' }
              ]
            },
            {
              subgrupo: 'Procesar Compras',
              icono: 'ti-file-invoice',
              pantallas: [
                { id: 'facturas-compra', nombre: 'Ingreso de compras', icono: 'ti-file-invoice', descripcion: 'Ingreso de la compra (bienes o servicios): compra de inventario sin facturar, artículos, carga al inventario, documento, proveedor, desglose fiscal, retención, detalle, detalle contable, contraseña de pago y pagos.' },
                { id: 'consultar-compras', nombre: 'Consultar Compras', icono: 'ti-file-search', descripcion: 'Resumen de los ingresos de compras (maestro y detalle) por empresa, proveedor y fechas, para modificar las que no están contabilizadas ni en un mes cerrado.', separador: true },
                { id: 'regularizacion-anticipos', nombre: 'Regularización anticipos', icono: 'ti-arrows-exchange', descripcion: 'Liquida los anticipos a proveedores (cheques y notas de débito) contra las compras por pagar y genera su póliza contable.', separador: true },
                { id: 'notas-credito-compras', nombre: 'Notas crédito compras', icono: 'ti-receipt-refund', descripcion: 'Notas de crédito y débito de los proveedores: factura de referencia, devolución al inventario, detalle contable y póliza.', separador: true },
                { id: 'productos-consignacion', nombre: 'Productos en consignación', icono: 'ti-packages', descripcion: 'Partes de depósito de los proveedores: envío o devolución de mercadería en consignación y su carga al inventario.' },
                { id: 'contrasenas-pago', nombre: 'Contraseñas de pago', icono: 'ti-key', descripcion: 'Recepción de facturas del proveedor: documentos recibidos, fecha estimada de pago, autorización, impresión y liquidación.' }
              ]
            }
          ]
        }
      ],
      mantenimientos: [
        {
          subgrupo: 'Inventarios',
          icono: 'ti-packages',
          pantallas: [
            { id: 'kardex-productos', nombre: 'Kardex de Productos', icono: 'ti-list-numbers', descripcion: 'Movimientos de inventario de cada producto por bodega: entradas, salidas, saldo y costo, con su documento de origen.' },
            { id: 'analisis-costos', nombre: 'Análisis de Costos', icono: 'ti-chart-line', descripcion: 'Compras de cada producto con su costo unitario, promedio ponderado, descuentos, bonificaciones, notas de crédito y costo neto.' }
          ]
        },
        {
          subgrupo: 'Precios',
          icono: 'ti-tags',
          pantallas: [
            { id: 'precios-proveedores', nombre: 'Listas de precios de proveedores', icono: 'ti-tags', descripcion: 'Lista de precios de cada proveedor sacada de sus compras (último precio, promedio y variación) con el mejor precio de los demás, su posición, el ahorro posible y el comparativo contra cada proveedor; sin proveedor, el ranking general. Gráficas, PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Controles',
          icono: 'ti-shield-check',
          pantallas: [
            { id: 'series-de-documentos', nombre: 'Series de documentos', icono: 'ti-list-numbers', descripcion: 'Correlativo de órdenes, ingresos, compras y notas: último y siguiente número, anulados, repetidos y los que faltan.' }
          ]
        }
      ]
    },
    opciones: {
      catalogos: [],
      procesos: ['Aprobación de órdenes de compra', 'Anulación de documentos'],
      reportes: [],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'inventarios',
    corto: 'Inventarios',
    color: 'ambar',
    nombre: 'Inventarios',
    icono: 'ti-packages',
    descripcion: 'Productos, bodegas, existencias y kardex.',
    // Catálogos (script 143): los grupos Generales y Proveedores de Compras y el grupo Productos de
    // Facturación/Ventas, con las mismas pantallas y tablas (se llenan al final de este archivo).
    subgrupos: {
      catalogos: [
        {
          subgrupo: 'Inventario de cultivo',
          soloCultivo: true,
          icono: 'ti-plant-2',
          pantallas: [
            { id: 'catalogo-cultivo', nombre: 'Catálogo de productos de cultivo', icono: 'ti-books', destacado: true, soloCultivo: true, descripcion: 'Semillas, sustratos, riego, control de clima, fertilizantes, fitosanitarios y empaque del cultivo, con sus tipos, características, variedades, bodegas y fotografías. Es aparte del catálogo de productos. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Inventario avícola',
          icono: 'ti-egg',
          soloAvicola: true,
          pantallas: [
            { id: 'catalogo-avicola', nombre: 'Catálogo de productos avícolas', icono: 'ti-books', soloAvicola: true, descripcion: 'Materias primas, alimento, medicinas, empaque y tamaños de huevo, con su costo y último proveedor.' }
          ]
        }
      ],
      registros: [
        {
          subgrupo: 'Movimientos',
          icono: 'ti-arrows-up-down',
          pantallas: [
            { id: 'entradas', nombre: 'Entradas', icono: 'ti-package-import', descripcion: 'Ingresos por compras y ajustes de compras (notas de proveedores) por fechas, proveedor, productos, bodega y tipo; por línea, producto, proveedor o documento, en PDF o Excel.' },
            { id: 'salidas', nombre: 'Salidas', icono: 'ti-package-export', descripcion: 'Salidas por ventas y ajustes de ventas (notas de clientes) por fechas, cliente, productos, bodega y tipo; por línea, producto, cliente o documento, en PDF o Excel.' },
            { id: 'vencimiento-productos', nombre: 'Vencimiento de productos', icono: 'ti-calendar-exclamation', descripcion: 'Productos vencidos y por vencer (3, 6, 12 o 18 meses) por bodega, con lote, vencimiento, fabricación, existencia, costo y valor; en PDF o Excel.' }
          ]
        },
        {
          subgrupo: 'Traslados y ajustes',
          icono: 'ti-arrows-exchange',
          pantallas: [
            { id: 'traslados-entre-bodegas', nombre: 'Traslados entre bodegas', icono: 'ti-arrows-exchange', descripcion: 'Traslado de productos de una bodega a otra con su lote y vencimiento: registrar, operar, revertir, anular e imprimir.' },
            { id: 'ajustes-por-lotes', nombre: 'Ajustes al inventario por lotes', icono: 'ti-barcode', descripcion: 'Cambio de lote, fabricación y vencimiento de una cantidad de producto en la bodega, con su motivo y costo.' },
            { id: 'ajustes-por-producto', nombre: 'Ajustes al inventario por producto', icono: 'ti-adjustments-horizontal', descripcion: 'Añadir o disminuir existencias de una bodega con su motivo, justificación, lote y costo.', separador: true },
            { id: 'devoluciones-reingresos', nombre: 'Devoluciones y reingresos', icono: 'ti-arrow-back-up-double', descripcion: 'Notas por devolución o reingreso de productos: tipo de nota, justificación, compra de ingreso y referencias, aplicar a inventario o revertir.' }
          ]
        }
      ],
      mantenimientos: [
        {
          subgrupo: 'Kardex',
          icono: 'ti-list-numbers',
          pantallas: [
            {
              subgrupo: 'Movimiento de Kardex',
              icono: 'ti-arrows-up-down',
              pantallas: [
                { id: 'kardex-con-costos', nombre: 'Kardex con costos', icono: 'ti-report-money', descripcion: 'Movimientos de cada producto en bodega con existencias, costo unitario, costo del movimiento, costo promedio y costo total; en PDF o Excel.' },
                { id: 'kardex-sin-costos', nombre: 'Kardex sin costos', icono: 'ti-list-numbers', descripcion: 'Movimientos de cada producto en bodega con lote, fabricación, vencimiento y existencias por lote y producto; en PDF o Excel.' }
              ]
            },
            {
              subgrupo: 'Análisis de Costos',
              icono: 'ti-chart-line',
              pantallas: [
                { id: 'analisis-costos-local', nombre: 'Análisis de costos local', icono: 'ti-chart-line', descripcion: 'Compras de cada producto con su costo unitario, promedio ponderado, descuentos, bonificaciones, notas de crédito y costo neto.' },
                { id: 'analisis-costo-importacion', nombre: 'Análisis costo importación', icono: 'ti-world-dollar', descripcion: 'Compras importadas con sus gastos extras prorrateados: costo unitario, gasto por unidad y costo con gastos en quetzales y dólares; reportes detallado, resumido y consolidado.' }
              ]
            }
          ]
        },
        {
          subgrupo: 'Control de inventario',
          icono: 'ti-adjustments-alt',
          pantallas: [
            { id: 'minimos-y-maximos', nombre: 'Mínimos y máximos', icono: 'ti-arrows-vertical', descripcion: 'Existencia contra puntos mínimos y máximos por producto y bodega: estado, cantidad y valor a pedir; mínimos y máximos editables.' },
            { id: 'ubicaciones', nombre: 'Ubicaciones', icono: 'ti-map-pin', descripcion: 'Estante, fila y bloque de cada producto; ubica varios a la vez y muestra los que no tienen lugar.' },
            { id: 'costos', nombre: 'Costos', icono: 'ti-coin', descripcion: 'Costo del catálogo contra el último costo y el promedio ponderado de compras, con la diferencia; actualización del costo.' }
          ]
        },
        {
          subgrupo: 'Inventario de cultivo',
          soloCultivo: true,
          icono: 'ti-plant-2',
          pantallas: [
            { id: 'inventario-cultivo', nombre: 'Inventario de cultivo', icono: 'ti-plant-2', destacado: true, soloCultivo: true, descripcion: 'Lo que hay en las bodegas de cada una de las ocho fases del tomate y en las de insumos: plantas, fruta, tarimas, fertilizantes y materiales, con entradas, consumos, traslados y ajustes. Es aparte del inventario de productos. PDF y Excel.' },
            { id: 'kardex-cultivo-con-costos', nombre: 'Kardex de cultivo con costos', icono: 'ti-report-money', soloCultivo: true, descripcion: 'Entradas, salidas y saldo de cada producto del cultivo —fertilizantes, fitosanitarios, riego, control de clima, semilla y empaque— y de las plantas y la fruta de cada lote, con costo unitario, valores y costo promedio. PDF y Excel.' },
            { id: 'kardex-cultivo-sin-costos', nombre: 'Kardex de cultivo sin costos', icono: 'ti-list-numbers', soloCultivo: true, descripcion: 'El mismo kardex solo con cantidades, para el personal de bodega y de campo: productos del cultivo, plantas y fruta, con su lote, su fase y su saldo. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Inventario avícola',
          icono: 'ti-egg',
          soloAvicola: true,
          pantallas: [
            { id: 'inventario-avicola', nombre: 'Inventario avícola', icono: 'ti-egg', destacado: true, soloAvicola: true, descripcion: 'Bodega de la granja, huevo por tamaño y aves por galpón, aparte del inventario general.' },
            { id: 'kardex-avicola-con-costos', nombre: 'Kardex avícola con costos', icono: 'ti-report-money', soloAvicola: true, descripcion: 'Entradas, salidas y saldo de productos, huevo y aves, con su valor.' },
            { id: 'kardex-avicola-sin-costos', nombre: 'Kardex avícola sin costos', icono: 'ti-list-numbers', soloAvicola: true, descripcion: 'El mismo kardex solo con cantidades, para el personal de bodega.' }
          ]
        }
      ],
      procesos: [
        {
          subgrupo: 'Procesos de inventario',
          icono: 'ti-settings-automation',
          pantallas: [
            { id: 'toma-fisica', nombre: 'Toma física', icono: 'ti-clipboard-check', descripcion: 'Fotografía de existencias de una bodega a una fecha de corte, conteo físico (ciego), diferencias valuadas y ajustes automáticos de sobrantes y faltantes; acta con firmas.' },
            { id: 'recalcular-costo-promedio', nombre: 'Recalcular costo promedio', icono: 'ti-calculator', descripcion: 'Promedio ponderado perpetuo de cada producto contra el costo del catálogo; aplica el costo a los productos marcados con su historial.' },
            { id: 'cierre-de-inventario', nombre: 'Cierre de inventario', icono: 'ti-lock', descripcion: 'Cierre mensual con los saldos por producto y bodega (libro de inventarios); un mes cerrado ya no acepta movimientos; reapertura con motivo.' },
            // Solo la empresa 1-01 (id de la localidad).
            { id: 'lector-celular', nombre: 'Celular como lector', icono: 'ti-device-mobile', soloEmpresa: [1], descripcion: 'El celular lee los códigos de barras con su cámara, como una pistola lectora: en el mismo celular o enlazado a la computadora con un código QR. Lo leído cae en la toma física, los traslados, los ajustes, el kardex y las existencias.' }
          ]
        }
      ],
      reportes: [
        {
          subgrupo: 'Reportes de inventario',
          icono: 'ti-report-analytics',
          pantallas: [
            { id: 'existencias-inventario', nombre: 'Existencias', icono: 'ti-packages', descripcion: 'Existencias a una fecha por bodega, producto y lote, con vencimiento; un producto o todos. PDF y Excel.' },
            { id: 'kardex-por-producto', nombre: 'Kardex por producto', icono: 'ti-list-details', descripcion: 'Movimientos del 1 de enero a la fecha con saldo inicial, entradas, salidas, saldo y costo promedio; un producto o todos. PDF y Excel.' },
            { id: 'valuacion-de-inventario', nombre: 'Valuación de inventario', icono: 'ti-report-money', descripcion: 'Existencia a una fecha valuada al costo promedio ponderado, con el porcentaje de cada producto. PDF y Excel.' },
            { id: 'valuacion-metodos', nombre: 'Valuación por método', icono: 'ti-stack-2', destacado: true, descripcion: 'La existencia al costo promedio, PEPS y UEPS, con la diferencia de cada producto. PDF y Excel.' },
            { id: 'rotacion-de-inventario', nombre: 'Rotación', icono: 'ti-refresh', descripcion: 'Rotación y días de inventario del 1 de enero a la fecha; clasificación alta, media, baja y sin movimiento. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Inventario de cultivo',
          icono: 'ti-plant-2',
          soloCultivo: true,
          pantallas: [
            { id: 'reportes-cultivo', nombre: 'Reportes de inventario de cultivo', icono: 'ti-report-analytics', destacado: true, soloCultivo: true, descripcion: 'Kardex, existencias, consumos, fruta y costos del cultivo entre dos fechas, por tipo de cultivo, variedad, finca, invernadero, etapa y lote de producción. Producción por un lado; materiales e insumos por otro. PDF y Excel.' }
          ]
        },
        {
          subgrupo: 'Inventario avícola',
          icono: 'ti-egg',
          soloAvicola: true,
          pantallas: [
            { id: 'reportes-avicola', nombre: 'Reportes de inventario avícola', icono: 'ti-report-analytics', soloAvicola: true, descripcion: 'Existencias, consumos, mezclas, compras, clasificación y salida de aves.' }
          ]
        }
      ]
    },
    opciones: {
      catalogos: [],
      registros: [],
      mantenimientos: [],
      procesos: [],
      reportes: [],
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'activos-fijos',
    corto: 'Activos Fijos',
    color: 'oliva',
    nombre: 'Activos fijos',
    icono: 'ti-building-warehouse',
    descripcion: 'Registro de activos, depreciación contable y fiscal (Ley del ISR), traslados, revaluaciones y bajas.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Catálogos de activos', icono: 'ti-list', pantallas: [
          { id: 'af-tipos', nombre: 'Tipos de activo', icono: 'ti-category', descripcion: 'Tipos con el % máximo del art. 28 de la Ley del ISR, % contable, vida útil, valor residual, método y las cuentas contables.' },
          { id: 'af-ubicaciones', nombre: 'Ubicaciones', icono: 'ti-map-pin', descripcion: 'Sede, edificio y área donde están los activos, con su encargado.' },
          { id: 'af-responsables', nombre: 'Responsables', icono: 'ti-user-check', descripcion: 'Personas que custodian los activos: empleado a cargo, puesto y departamento de Nóminas, e impresión de los activos asignados.' },
          { id: 'af-metodos', nombre: 'Métodos de depreciación', icono: 'ti-math-function', descripcion: 'Línea recta (la aceptada por la SAT), saldos decrecientes y suma de dígitos (solo contables), con un ejemplo de cada uno.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Movimientos de activos', icono: 'ti-edit', pantallas: [
          { id: 'af-altas', nombre: 'Altas de activos', icono: 'ti-circle-plus', descripcion: 'Ficha del activo: identificación, factura FEL, costo sin IVA, depreciación contable y fiscal, saldo inicial y etiqueta con código de barras; puede tomarse de una compra.' },
          { id: 'af-asignaciones', nombre: 'Asignación de Activos', icono: 'ti-user-shield', descripcion: 'Activos a cargo de una unidad organizacional y su empleado responsable, desde una fecha inicial hasta una final, con devolución, reasignación y la hoja de responsabilidad para firma.' },
          { id: 'af-bajas', nombre: 'Bajas', icono: 'ti-circle-minus', descripcion: 'Venta, donación, robo, destrucción u obsolescencia con el acta, el valor en libros, la ganancia o pérdida y la partida.' },
          { id: 'af-traslados', nombre: 'Traslados', icono: 'ti-arrows-exchange', descripcion: 'Cambio de ubicación, responsable o centro de costo con constancia firmada.' },
          { id: 'af-revaluaciones', nombre: 'Revaluaciones', icono: 'ti-trending-up', descripcion: 'Avalúos (NIC 16): superávit por revaluación o disminución, vida restante y partida; no cambian la base fiscal.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Parámetros de depreciación', icono: 'ti-tool', pantallas: [
          { id: 'af-vidas-utiles', nombre: 'Vidas útiles', icono: 'ti-hourglass', descripcion: 'Vida útil, valor residual y porcentajes fiscal y contable de cada tipo de activo.' },
          { id: 'af-porcentajes', nombre: 'Porcentajes de depreciación', icono: 'ti-percentage', descripcion: 'Porcentajes máximos de depreciación deducible de la Ley del ISR (Decreto 10-2012, art. 28).' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Procesos de activos', icono: 'ti-settings-automation', pantallas: [
          { id: 'af-depreciacion', nombre: 'Depreciación mensual', icono: 'ti-calendar-dollar', descripcion: 'Calcula la depreciación contable y fiscal del mes, muestra la partida por tipo y la aplica en Contabilidad; el último mes se puede reversar.' },
          { id: 'af-cierre', nombre: 'Cierre de activos', icono: 'ti-lock', descripcion: 'Cierre mensual con la fotografía de saldos; un mes cerrado ya no acepta movimientos; reapertura con motivo.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes y gráficas', icono: 'ti-report-analytics', pantallas: [
          { id: 'af-inventario', nombre: 'Inventario de activos', icono: 'ti-clipboard-list', descripcion: 'Costo, depreciación acumulada y valor en libros a una fecha por tipo, con gráficas. PDF y Excel.' },
          { id: 'af-dep-acumulada', nombre: 'Depreciación acumulada', icono: 'ti-report-money', descripcion: 'Cuadro mensual del año por activo y comparación contable contra fiscal (gasto no deducible). PDF y Excel.' },
          { id: 'af-por-ubicacion', nombre: 'Activos por ubicación', icono: 'ti-building', descripcion: 'Activos por ubicación y responsable para la toma física, con tarjetas de responsabilidad. PDF y Excel.' },
          { id: 'af-responsabilidad', nombre: 'Activos bajo responsabilidad', icono: 'ti-user-shield', descripcion: 'Activos a cargo de los empleados de una unidad organizacional o de todas, a una fecha, con las hojas de responsabilidad. PDF y Excel.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'presupuesto-flujo',
    corto: 'Presupuesto y Flujo',
    color: 'rosa',
    nombre: 'Presupuesto y flujo de efectivo',
    icono: 'ti-report-money',
    descripcion: 'Proyección de ingresos y egresos, flujo de efectivo y comparativo contra lo ejecutado.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Presupuesto', icono: 'ti-table', pantallas: [
          { id: 'rubros-presupuesto', nombre: 'Rubros de presupuesto', icono: 'ti-list-details', descripcion: 'Rubros que se presupuestan por grupo: ingresos, personal, financieros, administrativos, impuestos e inversiones.' },
          { id: 'rubros-cuentas', nombre: 'Rubros y cuentas contables', icono: 'ti-link', descripcion: 'Cuentas contables de cada rubro: de ellas sale la ejecución del presupuesto.' },
          { id: 'escenarios-presupuesto', nombre: 'Escenarios', icono: 'ti-adjustments', descripcion: 'Escenarios base, optimista y conservador con sus factores de ingresos y egresos.' }
        ] },
        { subgrupo: 'Flujo de efectivo', icono: 'ti-arrows-exchange', pantallas: [
          { id: 'rubros-de-flujo', nombre: 'Rubros de flujo', icono: 'ti-arrows-exchange', descripcion: 'Rubros del flujo por actividad (NIC 7) con su origen: manual, cobros o pagos.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Presupuesto', icono: 'ti-table-plus', pantallas: [
          { id: 'formulacion-presupuesto', nombre: 'Formulación del presupuesto', icono: 'ti-table-plus', descripcion: 'Presupuesto por rubro y mes con supuestos, versiones y envío a revisión.' },
          { id: 'modificaciones-presupuestarias', nombre: 'Modificaciones presupuestarias', icono: 'ti-arrows-shuffle', descripcion: 'Traslados, ampliaciones y reducciones del presupuesto aprobado con justificación.' }
        ] },
        { subgrupo: 'Flujo de efectivo', icono: 'ti-timeline', pantallas: [
          { id: 'proyeccion-de-flujo', nombre: 'Proyección de flujo', icono: 'ti-timeline', descripcion: 'Flujo de 13 semanas o 12 meses con saldo de bancos, cobros y pagos automáticos, escenario y alerta de saldo mínimo.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Presupuesto', icono: 'ti-settings-automation', pantallas: [
          { id: 'aprobacion-presupuesto', nombre: 'Aprobación de presupuestos', icono: 'ti-checks', descripcion: 'Revisión, aprobación (segregación de funciones), devolución, cierre y anulación de presupuestos.' },
          { id: 'ejecucion-presupuestaria', nombre: 'Ejecución presupuestaria', icono: 'ti-player-play', descripcion: 'Calcula la ejecución mes a mes desde las partidas contables y muestra el avance con semáforo.' },
          { id: 'simulador-flujo', nombre: 'Simulador de flujo de efectivo', icono: 'ti-adjustments-dollar', destacado: true, descripcion: 'Qué pasa con el efectivo si los clientes pagan tarde, se cobra menos cartera vencida, hay más plazo de proveedores, ventas nuevas o gastos fijos.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report-analytics', pantallas: [
          { id: 'presupuesto-vs-ejecutado-pf', nombre: 'Presupuesto vs. ejecutado', icono: 'ti-target-arrow', descripcion: 'Mes y acumulado por rubro con variación, % de ejecución y semáforo; o el ejecutado por mes. PDF y Excel.' },
          { id: 'estado-flujo-efectivo', nombre: 'Estado de flujo de efectivo', icono: 'ti-arrows-exchange-2', descripcion: 'NIC 7 por el método indirecto: operación, inversión y financiamiento, conciliado con caja y bancos. PDF y Excel.' },
          { id: 'flujo-proyectado-vs-real', nombre: 'Flujo proyectado vs. real', icono: 'ti-chart-arrows', descripcion: 'Entradas, salidas y saldo proyectados contra los movimientos reales de caja y bancos por período. PDF y Excel.' },
          { id: 'indicadores-financieros', nombre: 'Indicadores financieros', icono: 'ti-gauge', descripcion: 'Liquidez, prueba ácida, capital de trabajo, endeudamiento, rentabilidad y días de cobro con semáforo. PDF y Excel.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'sat',
    corto: 'Integraciones SAT',
    color: 'violeta',
    nombre: 'Integraciones SAT',
    icono: 'ti-building-bank',
    descripcion: 'Factura electrónica FEL y obligaciones con la SAT Guatemala.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Emisor', icono: 'ti-id-badge-2', pantallas: [
          { id: 'sat-emisor', nombre: 'Datos del emisor', icono: 'ti-id-badge-2', descripcion: 'NIT, nombre del emisor, régimen de IVA e ISR, agente retenedor y certificador FEL (sin claves).' },
          { id: 'sat-establecimientos', nombre: 'Establecimientos', icono: 'ti-building-store', descripcion: 'Establecimientos registrados en el RTU con su código SAT.' }
        ] },
        { subgrupo: 'FEL', icono: 'ti-file-certificate', pantallas: [
          { id: 'sat-tipos-dte', nombre: 'Tipos de DTE', icono: 'ti-file-certificate', descripcion: 'Documentos tributarios electrónicos (FACT, FCAM, FPEQ, FESP, NCRE, NDEB, NABN, RECI) y su efecto en el IVA.' },
          { id: 'sat-frases', nombre: 'Frases y escenarios', icono: 'ti-quote', descripcion: 'Frases que exige la SAT en los DTE según el régimen; se marcan las que aplican a la empresa.' }
        ] },
        { subgrupo: 'Parámetros', icono: 'ti-adjustments', pantallas: [
          { id: 'sat-parametros-cargas', nombre: 'Parámetros de cargas', icono: 'ti-file-import', descripcion: 'Destino de las facturas cargadas (caja chica o compras directas), si aplica a sucursales, la transacción contable y las cuentas que aplican.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'FEL', icono: 'ti-file-certificate', pantallas: [
          { id: 'sat-mant-dte', nombre: 'Documentos FEL (DTE)', icono: 'ti-file-certificate', descripcion: 'DTE del sistema anterior con emisor, receptor, ítems e impuestos, frases, complementos (cambiaria, exportación, notas), adendas, resultado, anulación e ID FEL.' },
          { id: 'sat-mant-ids', nombre: 'IDs FEL', icono: 'ti-id', descripcion: 'ID reservados en el sistema anterior con su estado y el DTE que lo usó.' },
          { id: 'sat-mant-frases', nombre: 'Tipos de frase y escenarios', icono: 'ti-quote', descripcion: 'Tipos de frase FEL con sus escenarios, texto en el DTE y si es exento de IVA.' },
          { id: 'sat-mant-frases-empresa', nombre: 'Frases FEL por empresa', icono: 'ti-blockquote', descripcion: 'Frases de la factura electrónica de la empresa elegida, comparadas con las de sus documentos certificados migrados.' },
          { id: 'sat-mant-tipos-doc', nombre: 'Tipos de documento FEL', icono: 'ti-files', descripcion: 'Códigos de documento del sistema anterior con su tipo de DTE.' },
          { id: 'sat-mant-conexion', nombre: 'Conexión del certificador', icono: 'ti-plug-connected', descripcion: 'Ambiente, URL y credenciales del certificador por empresa y sucursal.' },
          { id: 'sat-mant-errores', nombre: 'Errores FEL', icono: 'ti-alert-triangle', descripcion: 'Errores y rechazos de COFIDI al certificar, anular o consultar DTE, con el motivo, la respuesta del certificador y el XML enviado.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Documentos', icono: 'ti-files', pantallas: [
          { id: 'dte-emitidos', nombre: 'DTE emitidos', icono: 'ti-file-certificate', descripcion: 'Bandeja de facturas y notas del período: certificadas, pendientes de certificar y anuladas.' },
          { id: 'sat-historial-fel', nombre: 'Historial FEL (DTE certificados)', icono: 'ti-certificate', descripcion: 'DTE certificados en el sistema anterior con líneas, frases, abonos, anulaciones y errores, enlazados a sus facturas y notas. PDF y Excel.' },
          { id: 'dte-recibidos', nombre: 'DTE recibidos', icono: 'ti-file-download', descripcion: 'Facturas recibidas según el archivo de la SAT y si ya están registradas en compras.' },
          { id: 'constancias-retencion', nombre: 'Constancias de retención', icono: 'ti-receipt-tax', descripcion: 'Retenciones de IVA e ISR recibidas de clientes y emitidas a proveedores.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Facturas SAT', icono: 'ti-cloud-download', pantallas: [
          { id: 'obtener-facturas-sat', nombre: 'Obtener Facturas Compras', icono: 'ti-cloud-download', descripcion: 'Facturas recibidas de la SAT para el NIT de la empresa y un mes: descarga guiada desde la Agencia Virtual (o en línea con el certificador), validación del NIT y de las fechas, y estado de cada factura en compras. PDF y Excel.' },
          { id: 'obtener-facturas-ventas-sat', nombre: 'Obtener Facturas Ventas', icono: 'ti-cloud-upload', descripcion: 'Facturas emitidas que registra la SAT para el NIT de la empresa y un mes: descarga guiada desde la Agencia Virtual (o en línea con el certificador), validación del NIT y de las fechas, y si cada una está en las ventas del sistema. PDF y Excel.' }
        ] },
        { subgrupo: 'Impuestos', icono: 'ti-calculator', pantallas: [
          { id: 'conciliacion-fiscal', nombre: 'Conciliación fiscal', icono: 'ti-arrows-diff', descripcion: 'DTE de la SAT contra compras registradas, montos distintos y ventas sin certificar.' },
          { id: 'retenciones-periodo', nombre: 'Retenciones del período', icono: 'ti-receipt-refund', descripcion: 'Retenciones de IVA e ISR del mes fiscal: efectuadas a proveedores en compras y recibidas de clientes en ventas.' },
          { id: 'liquidacion-impuestos', nombre: 'Liquidación de impuestos', icono: 'ti-calculator', descripcion: 'IVA del mes (débito, crédito, retenciones, remanente), ISR e ISO; cierre del período fiscal.' },
          { id: 'impuestos-regimen', nombre: 'Cálculo de impuestos del régimen', icono: 'ti-receipt-tax', descripcion: 'Cálculo de cada obligación del calendario según el régimen: IVA, pequeño contribuyente, ISR mensual o trimestral, ISO, retenciones e ISR anual.' },
          { id: 'calendario-fiscal', nombre: 'Calendario fiscal', icono: 'ti-calendar-due', descripcion: 'Obligaciones del año según el régimen, con vencimientos y registro de su presentación.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Libros', icono: 'ti-books', pantallas: [
          { id: 'libro-ventas', nombre: 'Libro de ventas', icono: 'ti-book', descripcion: 'Libro de ventas y servicios del período con gravado, exento e IVA débito. PDF y Excel.' },
          { id: 'libro-compras', nombre: 'Libro de compras', icono: 'ti-book-2', descripcion: 'Libro de compras y servicios por período de presentación: bienes, servicios, combustibles, exento e IVA crédito. PDF y Excel.' }
        ] },
        { subgrupo: 'Análisis', icono: 'ti-chart-histogram', pantallas: [
          { id: 'resumen-iva', nombre: 'Resumen de IVA', icono: 'ti-chart-histogram', descripcion: 'IVA débito, crédito, retenciones, remanente y a pagar de cada mes del año, con gráficas.' },
          { id: 'dte-por-estado', nombre: 'DTE por estado', icono: 'ti-chart-pie', descripcion: 'Documentos emitidos por tipo y estado de certificación, con valores e IVA.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'nominas',
    corto: 'Nóminas, Planillas y RRHH',
    color: 'coral',
    nombre: 'Nóminas, Planillas y RRHH',
    icono: 'ti-users',
    descripcion: 'Empleados, planillas, IGSS, ISR y prestaciones.',
    grupos: [
      ...window.GRUPOS.filter((g) => !['reportes', 'ayuda'].includes(g.id)),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Personal', icono: 'ti-users', pantallas: [
          { id: 'nom-personas', nombre: 'Catálogo de personas', icono: 'ti-id', descripcion: 'Ficha general de la persona (generales, DPI, dirección, teléfonos): la base que se liga al empleado.' },
          { id: 'nom-consulta-personas', nombre: 'Consulta de personas', icono: 'ti-users-group', descripcion: 'Listado de las personas por tipo, estado, documento y empresa, con búsqueda, posibles duplicados y su detalle.', separador: true },
          { id: 'nom-empleados', nombre: 'Empleados', icono: 'ti-users', descripcion: 'Ficha del empleado ligada a Datos Personas: tipo de empleado, departamento, cargo, jornada, turno, reloj, IGSS, pago y pestañas de descuentos, bonificaciones, responsabilidades, suspensiones, inasistencias, vacaciones, records, historia y salario.' },
          { id: 'nom-consulta-empleados', nombre: 'Consulta de Empleados', icono: 'ti-file-search', descripcion: 'Todos los empleados con sus totales y, al elegir uno, su detalle: puesto, pago, IGSS, descuentos y bonificaciones fijas, préstamos, planillas y acciones de personal.', separador: true },
          { id: 'nom-clasificaciones', nombre: 'Clasificación de empleados', icono: 'ti-tags', descripcion: 'Administrativos, ventas, técnicos, mantenimiento, cultivo, avícola y las propias: se marca a qué grupo pertenece cada empleado y cada grupo puede llevar su nómina.' },
          { id: 'nom-departamentos', nombre: 'Unidades organizacionales', icono: 'ti-sitemap', descripcion: 'Áreas administrativas o funcionales de la empresa (departamentos): agrupan a los empleados, la planilla y el costo de personal.' },
          { id: 'nom-puestos', nombre: 'Puestos', icono: 'ti-briefcase', descripcion: 'Puestos con su departamento y salario base de referencia.' }
        ] },
        { subgrupo: 'Configuración', icono: 'ti-adjustments', pantallas: [
          { id: 'nom-conceptos', nombre: 'Conceptos de ingreso y descuento', icono: 'ti-list-details', descripcion: 'Comisiones, bonos, viáticos y descuentos con su afectación a IGSS, ISR y prestaciones.' },
          { id: 'nom-parametros', nombre: 'Parámetros de nómina', icono: 'ti-adjustments', descripcion: 'IGSS laboral y patronal, bonificación incentivo, salario mínimo, ISR de asalariados y cuentas de la partida.' },
          { id: 'nom-bancos-pago', nombre: 'Bancos para el pago', icono: 'ti-building-bank', descripcion: 'Bancos con los que se acredita la planilla y el formato del archivo de pago.' },
          { id: 'nom-motivos', nombre: 'Motivos de baja y ausencia', icono: 'ti-tags', descripcion: 'Renuncia, despido, fin de contrato y permisos, con su indemnización y goce de salario.' }
        ] },
        { subgrupo: 'Parámetros Nóminas', icono: 'ti-settings-cog', pantallas: [
          { id: 'nom-tipos-planilla', nombre: 'Tipos de planillas', icono: 'ti-file-spreadsheet', descripcion: 'Ordinaria mensual o quincenal, Bono 14, aguinaldo, liquidación y extraordinarias: qué calcula cada una.' },
          { id: 'nom-tipos-empleado', nombre: 'Tipos de empleados', icono: 'ti-user-cog', descripcion: 'Clasificación del personal que se asigna en la ficha del empleado.' },
          { id: 'nom-cargos', nombre: 'Cargos de empleados', icono: 'ti-briefcase', descripcion: 'Cargos o puestos con su departamento y salario base de referencia.', separador: true },
          { id: 'nom-jornadas', nombre: 'Jornadas laborales', icono: 'ti-clock', descripcion: 'Jornada diurna, mixta, nocturna y las propias de la empresa, con horas por día que dan el valor de la hora extra.' },
          { id: 'nom-turnos', nombre: 'Turnos de trabajo', icono: 'ti-clock-hour-4', descripcion: 'Turnos con hora de inicio y fin para la ficha del empleado.', separador: true },
          { id: 'nom-tipos-descuento', nombre: 'Tipos de descuentos', icono: 'ti-receipt-2', descripcion: 'Seguros, embargos, cuotas y otros descuentos: monto o porcentaje sugerido y si es básico.' },
          { id: 'nom-tipos-prestamo', nombre: 'Tipos de préstamos', icono: 'ti-cash-banknote', descripcion: 'Préstamos y anticipos: interés, cuotas máximas y monto máximo según el salario.' },
          { id: 'nom-tipos-bonificacion', nombre: 'Tipos de bonificaciones', icono: 'ti-gift', descripcion: 'Comisiones, bonos y otros ingresos, con su afectación a IGSS, ISR y prestaciones.' },
          { id: 'nom-operaciones-liquidacion', nombre: 'Operaciones para liquidaciones', icono: 'ti-file-certificate', descripcion: 'Rubros de la liquidación laboral y en qué casos aplica cada uno (renuncia, despido, fin de contrato).', separador: true },
          { id: 'nom-feriados', nombre: 'Días feriados y no hábiles', icono: 'ti-calendar-event', descripcion: 'Asuetos nacionales y locales del año (Código de Trabajo art. 127).' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'nom-tareas-tipos', nombre: 'Tipos de actividades por negocio', icono: 'ti-category', destacado: true, descripcion: 'Una pestaña por negocio y una paleta por grupo: qué comprende cada tipo y qué actividades lo usan.' },
          { id: 'nom-tareas', nombre: 'Tareas y Actividades', icono: 'ti-checklist', destacado: true, descripcion: 'Actividades por sistema y frecuencia (por horas, diaria, semanal, mensual o por rango de fechas), a quién le tocan, su planificación del mes y las justificaciones.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Novedades', icono: 'ti-clock-plus', pantallas: [
          { id: 'nom-novedades', nombre: 'Novedades del período', icono: 'ti-clock-plus', descripcion: 'Horas extra, ausencias, suspensiones IGSS, otros ingresos y descuentos del mes.' },
          { id: 'nom-prestamos', nombre: 'Anticipos y préstamos', icono: 'ti-cash-banknote', descripcion: 'Anticipos y préstamos con su cuota, que se descuenta en cada planilla.' },
          { id: 'nom-vacaciones', nombre: 'Vacaciones', icono: 'ti-beach', descripcion: 'Saldo de vacaciones (15 días por año) y registro de los goces.' }
        ] },
        { subgrupo: 'Movimientos de personal', icono: 'ti-user-edit', pantallas: [
          { id: 'nom-acciones', nombre: 'Acciones de personal', icono: 'ti-user-edit', descripcion: 'Aumentos, cambios de puesto, traslados, bajas y reingresos con su autorización e historial.' },
          { id: 'nom-suspensiones', nombre: 'Suspensiones IGSS y licencias', icono: 'ti-shield-heart', descripcion: 'Enfermedad, maternidad, accidente y licencias: rebajan solos los días de la planilla.' },
          { id: 'nom-embargos', nombre: 'Embargos judiciales', icono: 'ti-gavel', descripcion: 'Pensión alimenticia y otros embargos con su tope, descontados en cada planilla.' }
        ] },
        { subgrupo: 'Asistencia', icono: 'ti-fingerprint', pantallas: [
          { id: 'nom-marcaje', nombre: 'Marcaje Ingresos y Salidas', icono: 'ti-fingerprint', descripcion: 'Entrada, almuerzo y salida que cada empleado marca con su celular, verificados con la ubicación, y los lugares que visitan ruteros y técnicos.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'nom-kardex-actividades', nombre: 'Kardex de actividades', icono: 'ti-notebook', destacado: true, descripcion: 'Por tipo de actividad: empleados asignados, hora de inicio y de salida, galpón o invernadero, lote, área, recursos, costos y contabilización.' },
          { id: 'nom-tareas-registro', nombre: 'Registro de tareas y actividades', icono: 'ti-list-check', destacado: true, descripcion: 'Actividades del día de cada empleado, pendientes hasta que se marcan realizadas o no realizadas con su justificación y observaciones.' }
        ] },
        { subgrupo: 'Departamento técnico', icono: 'ti-tool', pantallas: [
          { id: 'nom-ordenes-trabajo', nombre: 'Órdenes de trabajo', icono: 'ti-tool', descripcion: 'Órdenes del departamento técnico: cliente, equipo, trabajos realizados, técnicos y materiales, con su PDF para que lo firme el cliente.' },
          { id: 'nom-comisiones-ot', nombre: 'Comisiones por órdenes de trabajo', icono: 'ti-percentage', descripcion: 'Órdenes del período con su factura, % y valor de la comisión, marca para pagar y totales por técnico.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Tablas legales', icono: 'ti-scale', pantallas: [
          { id: 'nom-isr-tabla', nombre: 'Tabla de ISR de asalariados', icono: 'ti-receipt-tax', descripcion: 'Deducción personal, tramos y tasas del ISR en relación de dependencia por año.' },
          { id: 'nom-salarios-minimos', nombre: 'Salarios mínimos', icono: 'ti-coin', descripcion: 'Salarios mínimos por año, actividad y circunscripción económica.' },
          { id: 'nom-asuetos', nombre: 'Días de asueto', icono: 'ti-calendar-event', descripcion: 'Asuetos nacionales del año (Semana Santa calculada) y fiestas locales.' },
          { id: 'nom-cuotas-igss', nombre: 'Cuotas IGSS, INTECAP e IRTRA', icono: 'ti-percentage', descripcion: 'Cuotas laboral y patronal vigentes por fecha.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Planillas', icono: 'ti-file-dollar', pantallas: [
          { id: 'nom-planilla', nombre: 'Procesar Nómina (Planilla)', icono: 'ti-file-dollar', descripcion: 'Planilla ordinaria, Bono 14 y aguinaldo: cálculo con el resultado de cada elemento, póliza, aprobación y pago.' },
          { id: 'nom-detalle-salarios', nombre: 'Detalle de salarios', icono: 'ti-cash-register', separador: true, descripcion: 'Nóminas por tipo de planilla: generar, horas extra, reversar, aprobar, pagar, póliza, recibos y cheques.' },
          { id: 'nom-liquidacion', nombre: 'Liquidación laboral', icono: 'ti-user-minus', descripcion: 'Salario pendiente, indemnización, aguinaldo, Bono 14 y vacaciones proporcionales al dar de baja.' },
          { id: 'nom-nominas-especiales', nombre: 'Nóminas especiales', icono: 'ti-calendar-dollar', descripcion: 'Nóminas temporales de período libre: carga de empleados, cálculo, cheques, recibos y archivo para el banco.' },
          { id: 'nom-liq-bono14', nombre: 'Liquidación Bono 14', icono: 'ti-gift', separador: true, descripcion: 'Promedio de salarios de julio a junio por empleado, recibo (finiquito), acreditación, pago y póliza.' },
          { id: 'nom-liq-aguinaldo', nombre: 'Liquidación Aguinaldo', icono: 'ti-confetti', descripcion: 'Promedio de salarios de diciembre a noviembre por empleado, recibo (finiquito), acreditación, pago y póliza.' },
          { id: 'nom-liq-vacaciones', nombre: 'Liquidación de vacaciones', icono: 'ti-beach', descripcion: 'Salida, días hábiles, retorno y pago de las vacaciones con el promedio de salarios, IGSS y deducciones.' },
          { id: 'nom-liq-persona', nombre: 'Liquidación por persona', icono: 'ti-user-x', descripcion: 'Liquidación laboral con el detalle de operaciones, promedios, finiquito, pago, póliza y constancia de ex-empleado.' },
          { id: 'nom-cambio-estado', nombre: 'Cambio de estado a empleados', icono: 'ti-user-check', separador: true, descripcion: 'Cambia el estado (activo, suspendido o baja) y la fecha de egreso de varios empleados a la vez.' }
        ] },
        { subgrupo: 'Cierre y pagos', icono: 'ti-lock', pantallas: [
          { id: 'nom-provision', nombre: 'Provisión de prestaciones', icono: 'ti-pig-money', descripcion: 'Provisión mensual de indemnización, aguinaldo, Bono 14 y vacaciones con su partida.' },
          { id: 'nom-pago-banco', nombre: 'Pago bancario', icono: 'ti-building-bank', descripcion: 'Archivo de acreditamiento de la planilla para cada banco.' },
          { id: 'nom-ajuste-isr', nombre: 'Ajuste anual de ISR', icono: 'ti-adjustments', descripcion: 'Recalcula el ISR del año y crea el ajuste en la planilla de diciembre.' },
          { id: 'nom-cierre', nombre: 'Cierre de nómina', icono: 'ti-lock', descripcion: 'Revisión y cierre del mes: un mes cerrado no acepta movimientos.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'nom-tareas-tablero', nombre: 'Tablero de actividades', icono: 'ti-layout-kanban', destacado: true, descripcion: 'Lo que tiene cada empleado en este momento, por unidad, puesto, empresa u organización; en cultivo por invernadero y lote, y en avícola por galpón y lote.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report', pantallas: [
          { id: 'nom-reporte-planilla', nombre: 'Planilla del período', icono: 'ti-file-spreadsheet', descripcion: 'Planilla por departamento con ingresos, descuentos, líquido y cuota patronal. PDF y Excel.' },
          { id: 'nom-boletas', nombre: 'Boletas de pago', icono: 'ti-receipt', descripcion: 'Boleta de cada empleado con ingresos, descuentos, líquido y firma de recibido.' },
          { id: 'nom-planilla-igss', nombre: 'Planilla del IGSS', icono: 'ti-shield-heart', descripcion: 'Salario afecto, cuota laboral y patronal por afiliado del mes.' },
          { id: 'nom-retenciones-isr', nombre: 'Retenciones de ISR', icono: 'ti-receipt-tax', descripcion: 'ISR retenido a cada asalariado por mes y total del año.' },
          { id: 'nom-libro-salarios', nombre: 'Libro de salarios', icono: 'ti-book', descripcion: 'Libro de salarios por empleado y período (Código de Trabajo art. 102).' },
          { id: 'nom-costo-personal', nombre: 'Costo de personal', icono: 'ti-chart-bar', descripcion: 'Sueldos, bonificación, prestaciones y cuota patronal por departamento y mes.' },
          { id: 'nom-provision-prestaciones', nombre: 'Provisión de prestaciones', icono: 'ti-pig-money', descripcion: 'Provisión mensual de indemnización, aguinaldo, Bono 14 y vacaciones por empleado.' }
        ] },
        { subgrupo: 'Asistencia', icono: 'ti-fingerprint', pantallas: [
          { id: 'nom-rep-marcaje', nombre: 'Reporte de marcaje', icono: 'ti-clock-check', descripcion: 'Marcajes de uno o todos los empleados comparados con el horario de su turno: tardanzas, salidas antes de hora y ausencias.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'nom-rep-tareas', nombre: 'Reporte de tareas y actividades', icono: 'ti-report-analytics', destacado: true, descripcion: 'Asignado contra ejecutado, cumplimiento, eficiencia y comparación de empleados por organización, empresa y sucursal, con gráficas y detalle.' }
        ] },
        { subgrupo: 'Personal', icono: 'ti-users', pantallas: [
          { id: 'nom-tablero', nombre: 'Tablero de personal', icono: 'ti-layout-dashboard', descripcion: 'Empleados, altas, bajas, rotación, antigüedad y costo de personal con gráficas.' },
          { id: 'nom-informe-empleador', nombre: 'Informe del Empleador', icono: 'ti-file-certificate', descripcion: 'Datos anuales para el Ministerio de Trabajo (art. 61 literal a), en Excel.' },
          { id: 'nom-constancias', nombre: 'Constancias', icono: 'ti-certificate', descripcion: 'Constancias de trabajo, de ingresos y de retención de ISR.' },
          { id: 'nom-pendientes', nombre: 'Vacaciones y préstamos pendientes', icono: 'ti-hourglass', descripcion: 'Días de vacaciones por gozar con su valor y saldos de préstamos.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'distribucion',
    corto: 'Distribución y Rutas',
    color: 'azul',
    nombre: 'Distribución y Rutas',
    icono: 'ti-truck-delivery',
    hereda: 'inventarios',
    descripcion: 'Rutas óptimas por zona, vehículos, ruteros, carga con lector, entregas con GPS y cierre diario.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Distribución', icono: 'ti-truck', pantallas: [
          { id: 'dr-zonas', nombre: 'Zonas y sectores', icono: 'ti-map-2', descripcion: 'Territorio de distribución por departamento, municipio y zonas, con su color en el mapa.' },
          { id: 'dr-geocercas', nombre: 'Geocercas, peajes y restricciones viales', icono: 'ti-polygon', descripcion: 'Zonas rojas, urbanas y rurales, peajes con su tarifa y restricciones viales con horario, días y tipos de vehículo, dibujados en el mapa.' },
          { id: 'dr-vehiculos', nombre: 'Vehículos', icono: 'ti-truck', descripcion: 'Placa, capacidad en peso, volumen y tarimas, tipo de carga, rendimiento, costo por kilómetro, restricciones, seguro y tarjeta de circulación; cada vehículo tiene su bodega móvil.' },
          { id: 'dr-ruteros', nombre: 'Ruteros y pilotos', icono: 'ti-steering-wheel', descripcion: 'Pilotos, ayudantes y vendedores con su licencia, turno, habilidades, zonas, vehículo y usuario del sistema para el celular.', separador: true },
          { id: 'dr-puntos', nombre: 'Puntos de entrega y georreferencia', icono: 'ti-map-pin', descripcion: 'Lugares de entrega de cada cliente con sus coordenadas, horario de recepción, tiempo de descarga, tipo de acceso y prioridad.' },
          { id: 'dr-motivos', nombre: 'Incidencias y motivos', icono: 'ti-alert-triangle', descripcion: 'Códigos estándar de entregas fallidas, devoluciones, retrasos y desvíos; se eligen en Entregas y en Tiempos de recorrido.', separador: true },
          { id: 'dr-clientes', nombre: 'Clientes', icono: 'ti-users', descripcion: 'Clientes que se visitan en las rutas: la misma ficha de Facturación y ventas, solo con los que tienen marcado «Aplica Ruta».' },
          { id: 'dr-geo-clientes', nombre: 'Geolocalización de clientes', icono: 'ti-map-pin-search', descripcion: 'La IA interpreta la dirección de los clientes con «Aplica Ruta», busca su ubicación y la muestra en el mapa para confirmarla.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'dr-tipos-actividades', nombre: 'Tipos de actividades de rutas', icono: 'ti-category', descripcion: 'Planificación, entrega, vehículos y cierre de ruta: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Operación', icono: 'ti-route', pantallas: [
          { id: 'dr-rutas', nombre: 'Diseño de rutas', icono: 'ti-route', destacado: true, descripcion: 'Paradas de cada ruta en el mapa con el recorrido óptimo calculado, distancia y tiempo estimados y días de visita.' },
          { id: 'dr-planificacion', nombre: 'Planificación del día', icono: 'ti-calendar-event', descripcion: 'Viajes del día con sus paradas y las facturas o productos que se entregan a cada cliente; calcula la carga.', separador: true },
          { id: 'dr-carga', nombre: 'Carga y despacho', icono: 'ti-truck-loading', descripcion: 'Carga del vehículo con el lector de código de barras contra lo pedido y la existencia; el despacho traslada el inventario al vehículo.' },
          { id: 'dr-entregas', nombre: 'Entregas (celular)', icono: 'ti-device-mobile', destacado: true, descripcion: 'Para el rutero: paradas en orden, navegación, entrega escaneando, cobro, foto, firma y posición GPS.', separador: true },
          { id: 'dr-geo', nombre: 'Geolocalización', icono: 'ti-map-pin-check', destacado: true, descripcion: 'Compara el GPS de cada persona con los clientes de su ruta: si estuvo en el lugar, a qué hora, a qué distancia y en qué orden; luego se valida.' },
          { id: 'dr-tiempos', nombre: 'Tiempos de recorrido', icono: 'ti-clock-pin', descripcion: 'Hora y minutos estimados y reales de un punto a otro de cada viaje; se recalculan en cada Entrada y Salida, con tráfico, IA e incidentes.' }
        ] },
        { subgrupo: 'Datos operativos', icono: 'ti-clipboard-data', pantallas: [
          { id: 'dr-pedidos', nombre: 'Pedidos y órdenes de entrega', icono: 'ti-clipboard-list', destacado: true, descripcion: 'Productos de cada pedido con su peso, volumen, fragilidad y temperatura, y la fecha y hora comprometidas; se programan en los viajes.' },
          { id: 'dr-disponibilidad', nombre: 'Disponibilidad diaria', icono: 'ti-user-check', descripcion: 'Asistencia de pilotos y ayudantes, y estado mecánico de cada vehículo: disponible, en ruta, en taller o fuera de servicio.', separador: true },
          { id: 'dr-telemetria', nombre: 'Telemetría y GPS', icono: 'ti-gauge', descripcion: 'Ubicación, velocidad, combustible, paradas no autorizadas y avisos de cada vehículo durante el día; conexión del equipo GPS.' },
          { id: 'dr-mensajes', nombre: 'Mensajes a pilotos', icono: 'ti-message-exclamation', destacado: true, descripcion: 'Envía un mensaje de emergencia que aparece en el celular del piloto sobre lo que esté haciendo, y muestra si llegó, si lo leyó y qué contestó.' },
          { id: 'dr-mensajes-pilotos', nombre: 'Mensajes de Pilotos', icono: 'ti-message-2-up', descripcion: 'El piloto escribe o dicta un mensaje y elige a quién le llega: todos los pilotos, la oficina administrativa o un cliente. La oficina los atiende y responde.' },
          { id: 'dr-pod', nombre: 'Pruebas de entrega', icono: 'ti-signature', descripcion: 'Firma, fotografía, códigos escaneados y hora exacta de llegada y salida de cada entrega, con su comprobante en PDF.', separador: true },
          { id: 'dr-bitacora', nombre: 'Bitácora de incidencias', icono: 'ti-notebook', descripcion: 'Lo que reporta el piloto, la oficina y el sistema durante los viajes, con su gravedad, lugar y seguimiento.', separador: true },
          { id: 'dr-gastos', nombre: 'Reporte de Gastos', icono: 'ti-receipt', destacado: true, descripcion: 'Combustible, peajes, viáticos y demás gastos de las rutas con su factura o recibo; los logísticos y la depreciación se obtienen solos y cada gasto genera su póliza.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Motor inteligente', icono: 'ti-wand', pantallas: [
          { id: 'dr-geocodificar', nombre: 'Geocodificación y validación', icono: 'ti-map-search', descripcion: 'Limpia las direcciones, busca su ubicación en el mapa y señala las que están lejos de donde se entrega, repetidas o fuera de lugar.' },
          { id: 'dr-optimizar', nombre: 'Optimización de rutas', icono: 'ti-route-alt-left', destacado: true, descripcion: 'Reparte los pedidos del día entre los vehículos y ordena cada recorrido según horarios, tráfico medido, capacidad y costo.' },
          { id: 'dr-balanceo', nombre: 'Balanceo de carga', icono: 'ti-scale', descripcion: 'Horas, paradas y carga de cada vehículo y persona: quién trabaja de más, quién tiene tiempo y el botón para equilibrar un día.', separador: true },
          { id: 'dr-reoptimizar', nombre: 'Re-optimización en ruta', icono: 'ti-refresh-dot', descripcion: 'Con los vehículos en la calle: cambia el orden por un bloqueo, mete un pedido urgente o pasa las paradas de un vehículo con falla.' },
          { id: 'dr-torre', nombre: 'Torre de control y alertas', icono: 'ti-broadcast', destacado: true, descripcion: 'Llegada estimada de cada viaje y avisos automáticos de desvío, retraso y paradas prolongadas, también desde otras pantallas.' }
        ] },
        { subgrupo: 'Seguimiento', icono: 'ti-current-location', pantallas: [
          { id: 'dr-vehiculos-vivo', nombre: 'Vehículos en tiempo real', icono: 'ti-current-location', destacado: true, descripcion: 'Dónde está ahora cada vehículo asignado a las rutas de hoy: en movimiento, detenido, sin señal o sin salir, con su siguiente parada; se actualiza cada 10 segundos.' }
        ] },
        { subgrupo: 'Cierre', icono: 'ti-lock', pantallas: [
          { id: 'dr-cierre', nombre: 'Cierre diario de rutas', icono: 'ti-lock-check', descripcion: 'Entregado, devuelto y cobrado de cada viaje; efectivo recibido, kilometraje y combustible; regresa al inventario lo no entregado.' }
        ] },
        { subgrupo: 'Evaluación', icono: 'ti-arrows-diff', pantallas: [
          { id: 'dr-plan-real', nombre: 'Planificado versus Real', icono: 'ti-arrows-diff', descripcion: 'Entre dos fechas: rutas programadas y realizadas, productos planificados y entregados, y kilómetros, tiempos y costos del algoritmo contra lo ejecutado.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Seguimiento', icono: 'ti-map-route', pantallas: [
          { id: 'dr-mapa', nombre: 'Mapa en vivo', icono: 'ti-map-route', descripcion: 'Posición de los vehículos en ruta, su recorrido y el estado de cada parada, actualizado cada 30 segundos.' },
          { id: 'dr-tablero', nombre: 'Tablero de distribución', icono: 'ti-layout-dashboard', descripcion: 'Avance del día por viaje, atrasos, efectividad, kilómetros y cobros con gráficas.' }
        ] },
        { subgrupo: 'Reportes', icono: 'ti-report', pantallas: [
          { id: 'dr-rep-otif', nombre: 'Cumplimiento de entregas (OTIF)', icono: 'ti-target-arrow', destacado: true, descripcion: 'Porcentaje de entregas a tiempo y completas frente a lo planificado, por cliente, ruta, vehículo, piloto o mes, y por qué no se cumplió.' },
          { id: 'dr-rep-flota', nombre: 'Utilización de flota', icono: 'ti-truck', descripcion: 'Ocupación de peso y volumen de cada vehículo, horas productivas, tiempos muertos y días sin salir.' },
          { id: 'dr-rep-costos', nombre: 'Costo logístico', icono: 'ti-coins', descripcion: 'Costo por kilómetro, por entrega y por caja o unidad: combustible, vehículo, personal, viáticos y peajes.' },
          { id: 'dr-rep-hoja-ruta', nombre: 'Hoja de ruta', icono: 'ti-route-2', descripcion: 'Paradas del viaje en orden con lo que se entrega, lo que se cobra y espacio para la firma.' },
          { id: 'dr-rep-carga', nombre: 'Manifiesto de carga del período', icono: 'ti-truck-loading', descripcion: 'Pedido, cargado, entregado y devuelto por producto, con los más cargados y devueltos.' },
          { id: 'dr-rep-entregas', nombre: 'Entregas por cliente y ruta', icono: 'ti-package-export', descripcion: 'Visitas, entregas, rechazos, efectividad y cobros por cliente, ruta o fecha.' },
          { id: 'dr-rep-devoluciones', nombre: 'Devoluciones y causa raíz', icono: 'ti-truck-return', descripcion: 'Pareto de los motivos de rechazo o no entrega con su responsable, y las visitas, clientes y productos afectados.' },
          { id: 'dr-rep-vehiculos', nombre: 'Kilómetros y combustible por vehículo', icono: 'ti-gas-station', descripcion: 'Km recorridos, galones, rendimiento real contra la ficha, costo por km y viáticos.' },
          { id: 'dr-rep-ruteros', nombre: 'Productividad por rutero', icono: 'ti-users', descripcion: 'Viajes, visitas, efectividad, cobros, diferencias de caja y comisión por rutero.' },
          { id: 'dr-rep-gps', nombre: 'Recorrido GPS por rutero', icono: 'ti-map-pin-2', descripcion: 'Hora del despacho, señales GPS, kilómetros del GPS contra el odómetro y velocidad máxima de cada persona.' },
          { id: 'dr-rep-liquidacion', nombre: 'Liquidación diaria', icono: 'ti-cash', descripcion: 'Efectivo esperado contra recibido por viaje cerrado, con faltantes y sobrantes.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'cultivo',
    corto: 'Administración de Cultivos',
    color: 'verde',
    nombre: 'Administración de Cultivos',
    icono: 'ti-plant-2',
    descripcion: 'Lotes de tomate por etapas, de la bandeja a la exportación, con alertas, sanidad, cosecha y costos.',
    grupos: [
      window.GRUPOS[0],
      { id: 'mantenimientos', nombre: 'Producción', icono: 'ti-plant-2' },
      { id: 'servicios', nombre: 'Cosecha y finanzas', icono: 'ti-truck-delivery' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Productos', icono: 'ti-books', pantallas: [
          { id: 'cul-productos', nombre: 'Productos de cultivo', icono: 'ti-plant-2', destacado: true, descripcion: 'Semillas, sustratos, riego, clima, fertilizantes, fitosanitarios y empaque: productos, tipos, variedades, bodegas y fotografías.' }
        ] },
        { subgrupo: 'Precios y clientes', icono: 'ti-tags', pantallas: [
          { id: 'cul-precios', nombre: 'Precios por tipo de cliente', icono: 'ti-tags', destacado: true, descripcion: 'Precio A, B y C de cada variedad por kilo: al vender se coloca solo según el tipo del cliente.' },
          { id: 'cul-clientes-tipo', nombre: 'Clientes y su tipo', icono: 'ti-users-group', descripcion: 'Cada cliente con su tipo A, B o C, su NIT y su teléfono.' }
        ] },
        { subgrupo: 'Fincas y variedades', icono: 'ti-map-pin', pantallas: [
          { id: 'cul-fincas', nombre: 'Fincas', icono: 'ti-map-pin', descripcion: 'Lugares donde se cultiva, con su ubicación y altitud.' },
          { id: 'cul-variedades', nombre: 'Variedades de tomate', icono: 'ti-seeding', descripcion: 'Tipo, hábito, densidad, rendimiento y precio de cada variedad.' },
          { id: 'cul-invernaderos', nombre: 'Invernaderos', icono: 'ti-building-tunnel', descripcion: 'Área interna y externa, capacidad, microclima, fases que recibe y fotografías.' },
          { id: 'cul-viveros', nombre: 'Piloneras', icono: 'ti-plant', descripcion: 'Viveros que venden pilones, con su certificado y vencimiento.' }
        ] },
        { subgrupo: 'Plantilla del cultivo', icono: 'ti-timeline', pantallas: [
          { id: 'cul-etapas', nombre: 'Etapas y condiciones', icono: 'ti-timeline', descripcion: 'Días de cada etapa y rangos de temperatura, pH y humedad que generan alertas.' },
          { id: 'cul-labores-base', nombre: 'Labores por etapa', icono: 'ti-list-check', descripcion: 'Labores que forman el calendario de cada lote nuevo.' },
          { id: 'cul-procesos', nombre: 'Procesos internos y externos', icono: 'ti-layout-grid', descripcion: 'Qué se hace en cada área y etapa, cada cuánto y qué se anota.' }
        ] },
        { subgrupo: 'Sanidad', icono: 'ti-bug', pantallas: [
          { id: 'cul-plagas', nombre: 'Plagas y enfermedades', icono: 'ti-bug', descripcion: 'Tipos de enfermedades, síntomas, manejo, fotografías y muestras de cada proceso.' },
          { id: 'cul-fitosanitarios', nombre: 'Productos fitosanitarios', icono: 'ti-spray', descripcion: 'Registro MAGA, carencia, reingreso y dosis de cada producto.' }
        ] },
        { subgrupo: 'Nutrición e inocuidad', icono: 'ti-shield-check', pantallas: [
          { id: 'cul-fertilizantes', nombre: 'Fertilizantes', icono: 'ti-flask-2', descripcion: 'Porcentaje de nutrientes, registro MAGA y producto del inventario.' },
          { id: 'cul-plan-nutricion', nombre: 'Plan de nutrición', icono: 'ti-target-arrow', descripcion: 'Kilos de cada nutriente por hectárea en cada etapa.' },
          { id: 'cul-controles-base', nombre: 'Controles sanitarios', icono: 'ti-clipboard-check', descripcion: 'Qué se revisa, cada cuánto y su base legal.' },
          { id: 'cul-formatos-calidad', nombre: 'Formatos de calidad', icono: 'ti-clipboard-list', descripcion: 'Puntos, límites y base de cada documento de calidad por etapa.' }
        ] },
        { subgrupo: 'Parámetros', icono: 'ti-adjustments', pantallas: [
          { id: 'cul-requisitos', nombre: 'Requisitos por destino', icono: 'ti-file-certificate', descripcion: 'Documentos y pasos que debe cumplir un embarque.' },
          { id: 'cul-parametros', nombre: 'Parámetros generales', icono: 'ti-adjustments', descripcion: 'Calendario, empaque, IVA, contabilidad automática, categoría sanitaria y avisos de clima.' },
          { id: 'cul-cuentas', nombre: 'Cuentas contables', icono: 'ti-list-numbers', descripcion: 'Cuenta de cada concepto, general o propia de cada etapa.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'cul-tipos-actividades', nombre: 'Tipos de actividades del cultivo', icono: 'ti-category', descripcion: 'Terreno, trasplante, labores, riego, sanidad, cosecha y cierre: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Producción', icono: 'ti-plant-2', pantallas: [
          { id: 'cul-tablero', nombre: 'Tablero de producción', icono: 'ti-layout-dashboard', descripcion: 'Etapa de cada lote, avance, cosecha estimada y lo que hay que atender hoy.' },
          { id: 'cul-lotes', nombre: 'Lotes de producción', icono: 'ti-plant-2', descripcion: 'Ficha de cada lote: labores, clima, fertilización y calidad de cada etapa.' },
          { id: 'cul-labores', nombre: 'Labores de campo', icono: 'ti-checklist', descripcion: 'Labores pendientes y hechas de todos los lotes.' },
          { id: 'cul-personal', nombre: 'Personal y nómina', icono: 'ti-users-group', descripcion: 'Empleados de la finca, tareas de cada día y nóminas cargadas a los lotes.' },
          { id: 'cul-sanidad', nombre: 'Sanidad y carencia', icono: 'ti-bug', descripcion: 'Monitoreo de plagas, aplicaciones y fecha en que se puede cortar.' },
          { id: 'cul-ubicaciones', nombre: 'Ubicación de plantas', icono: 'ti-map-pin', descripcion: 'En qué invernadero está cada lote, cuánto espacio queda y qué toca mover.' },
          { id: 'cul-fotografias', nombre: 'Fotografías por fase y lote', icono: 'ti-camera', descripcion: 'Imágenes de cada fase y proceso de cada lote de producción.' }
        ] },
        { subgrupo: 'Controles', icono: 'ti-shield-check', pantallas: [
          { id: 'cul-nutricion', nombre: 'Fertilización por etapa', icono: 'ti-droplet-half-2', descripcion: 'Fertilizantes aplicados y su aporte contra el plan de cada etapa.' },
          { id: 'cul-clima', nombre: 'Control de clima', icono: 'ti-cloud-rain', descripcion: 'Temperatura, humedad, lluvia y viento, con avisos de helada y tizón tardío.' },
          { id: 'cul-sanitizacion', nombre: 'Sanitización e inocuidad', icono: 'ti-shield-check', descripcion: 'Licencias, limpieza, análisis y demás controles que pide el MAGA.' },
          { id: 'cul-bitacora', nombre: 'Procesos por área', icono: 'ti-clipboard-data', descripcion: 'Registro y supervisión del área externa y de las etapas A a D.' },
          { id: 'cul-enfermedades', nombre: 'Enfermedades y muestras', icono: 'ti-virus-search', descripcion: 'Muestras de cada revisión y plantas enfermas por lote y fase.' },
          { id: 'cul-calidad', nombre: 'Documentos de calidad', icono: 'ti-file-check', descripcion: 'Control de calidad de cada etapa: llenar, emitir, firmar y corregir.' }
        ] }
      ],
      servicios: [
        { subgrupo: 'Planificación', icono: 'ti-calendar-stats', pantallas: [
          { id: 'cul-planificacion', nombre: 'Planificación de producción y venta', icono: 'ti-calendar-stats', destacado: true, descripcion: 'Cuánto se espera producir y vender en cada periodo, por lote, calidad y mercado.' },
          { subgrupo: 'Asignación de Actividades', icono: 'ti-user-plus', abierto: true, pantallas: [
            { id: 'cul-kardex-actividades', nombre: 'Asignación por actividad', etiqueta: 'Tipo de Actividad', icono: 'ti-category', destacado: true, descripcion: 'Quién hizo cada actividad, de qué hora a qué hora, en qué invernadero, lote y área, con sus recursos, costos y contabilización.' },
            { id: 'cul-asignacion-invernadero', nombre: 'Asignación por invernadero', etiqueta: 'Invernaderos', icono: 'ti-plant-2', destacado: true, descripcion: 'Primero el invernadero con su lote y sus áreas, después la actividad y al final el personal. Muestra quién está asignado en cada invernadero.' },
            { id: 'cul-asignacion-persona', nombre: 'Asignación por persona', etiqueta: 'Personal Específico', icono: 'ti-user-check', destacado: true, descripcion: 'Elige a una persona o a todo el personal de producción, una o varias actividades y al final el invernadero con sus áreas.' }
          ] }
        ] },
        { subgrupo: 'Cosecha y envío', icono: 'ti-truck-delivery', pantallas: [
          { id: 'cul-registrar-actividades', nombre: 'Registrar actividades', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Actividades asignadas entre dos fechas, para registrar lo que se hizo con los valores que pide cada una.' },
          { id: 'cul-cosecha', nombre: 'Cosecha y clasificación', icono: 'ti-basket', descripcion: 'Cortes de cada lote, clasificación de la fruta y tarimas.' },
          { id: 'cul-embarques', nombre: 'Empaque y exportación', icono: 'ti-truck-delivery', descripcion: 'Requisitos, tarimas, cadena de frío, factura, gastos y cobros de cada embarque.' }
        ] },
        { subgrupo: 'Finanzas del cultivo', icono: 'ti-cash', pantallas: [
          { id: 'cul-gastos', nombre: 'Gastos y pagos', icono: 'ti-receipt-2', descripcion: 'Gastos de cada etapa, compras al crédito y pagos, con su póliza.' },
          { id: 'cul-inversiones', nombre: 'Inversiones y depreciación', icono: 'ti-building-warehouse', descripcion: 'Túneles, invernaderos, riego y equipo, y su depreciación mensual.' },
          { id: 'cul-ingresos', nombre: 'Ingresos y cobros', icono: 'ti-cash-banknote', descripcion: 'Ventas locales y de exportación, lo que falta cobrar y los cobros.' },
          { id: 'cul-entregas', nombre: 'Entregas y comisiones', icono: 'ti-signature', destacado: true, descripcion: 'El cliente recibe con su firma o su huella en el celular; entregas y comisión de cada persona.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Cierre', icono: 'ti-calendar-check', pantallas: [
          { id: 'cul-cierre-actividades', nombre: 'Cierre de Actividades', icono: 'ti-lock', destacado: true, descripcion: 'Un administrador cierra lo que hizo cada empleado en el día o entre dos fechas, por invernadero y por persona.' }
        ] },
        { subgrupo: 'Inventario', icono: 'ti-clipboard-check', pantallas: [
          { id: 'cul-toma-fisica', nombre: 'Toma Física de Inventario', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Conteo de fertilizantes, fitosanitarios, semilla, empaque y materiales por bodega; muestra las diferencias y actualiza la existencia.' }
        ] },
        { subgrupo: 'Contabilidad', icono: 'ti-book', pantallas: [
          { id: 'cul-contabilizar', nombre: 'Contabilización', icono: 'ti-book-upload', descripcion: 'Póliza de cada gasto, pago, inversión, ingreso, exportación y cierre de lote.' }
        ] },
        { subgrupo: 'Planificación', icono: 'ti-target-arrow', pantallas: [
          { id: 'cul-plan-ejecutado', nombre: 'Planificado contra ejecutado', icono: 'ti-target-arrow', destacado: true, descripcion: 'Lo planificado frente a lo producido y vendido: cumplimiento, diferencias y avance, por lote y mercado.' }
        ] },
        { subgrupo: 'Costos y ganancia', icono: 'ti-calculator', pantallas: [
          { id: 'cul-calculo', nombre: 'Cálculo de costos', icono: 'ti-calculator', destacado: true, descripcion: 'Costo por tipo de cultivo, lote, invernadero, fase, insumos, fertilizantes, nóminas, otros gastos, plantas dañadas y lo contabilizado.' },
          { id: 'cul-calculo-ventas', nombre: 'Cálculo de ventas', icono: 'ti-cash-register', destacado: true, descripcion: 'Lo vendido por tipo de cultivo, lote, invernadero, destino y cliente, con la fruta por vender, el cobro, el IVA y las pólizas.' },
          { id: 'cul-compras-ventas', nombre: 'Compras contra ventas', icono: 'ti-scale', destacado: true, descripcion: 'Lo comprado frente a lo vendido por mes, y la rentabilidad de cada variedad, lote, invernadero y destino.' },
          { id: 'cul-ganancia', nombre: 'Ganancia neta del cultivo', icono: 'ti-trending-up', destacado: true, descripcion: 'De la venta con IVA a la ganancia neta: costo de lo vendido, gastos, ISR, escenarios de precio y punto de equilibrio.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Inventarios', icono: 'ti-packages', pantallas: [
          { id: 'cul-con-productos', nombre: 'Inventario de productos', icono: 'ti-plant-2', destacado: true, descripcion: 'Plantas por invernadero y por fase, y fruta en acopio y cuarto frío.' },
          { id: 'cul-con-suministros', nombre: 'Inventario de suministros', icono: 'ti-building-warehouse', destacado: true, descripcion: 'Fertilizantes, fitosanitarios, semilla, riego y empaque por bodega.' }
        ] },
        { subgrupo: 'Kardex', icono: 'ti-list-details', pantallas: [
          { id: 'cul-con-kardex', nombre: 'Kardex de producción', icono: 'ti-list-details', destacado: true, descripcion: 'Plantas y fruta de cada lote, con lo que entró, salió y su costo.' },
          { id: 'cul-con-kardex-costos', nombre: 'Kardex con costos', icono: 'ti-report-money', descripcion: 'Entradas, salidas y saldo de cada producto, con su valor.' },
          { id: 'cul-con-kardex-sin-costos', nombre: 'Kardex sin costos', icono: 'ti-list-numbers', descripcion: 'El mismo kardex solo con cantidades, para el personal de bodega.' }
        ] },
        { subgrupo: 'Finanzas y nómina', icono: 'ti-cash', pantallas: [
          { id: 'cul-con-operaciones', nombre: 'Operaciones financieras', icono: 'ti-arrows-exchange', destacado: true, descripcion: 'Compras, ventas, cobros, pagos y operaciones especiales, con su póliza, su banco, su saldo y su IVA.' },
          { id: 'cul-con-nominas', nombre: 'Nóminas aplicadas', icono: 'ti-users', destacado: true, descripcion: 'Cada nómina de la producción, a qué se cargó, su póliza y su pago, por empleado y por destino.' }
        ] },
        { subgrupo: 'Consultas', icono: 'ti-file-search', pantallas: [
          { id: 'cul-finanzas', nombre: 'Finanzas por etapa', icono: 'ti-chart-histogram', descripcion: 'Costos, inversión, ingresos, pagos y cobros por etapa, por lote y por mes.' },
          { id: 'cul-costos', nombre: 'Costos y ganancia por lote', icono: 'ti-coins', descripcion: 'Costo por etapa y rubro, costo por kg, ventas y ganancia esperada.' },
          { id: 'cul-trazabilidad', nombre: 'Trazabilidad', icono: 'ti-route', descripcion: 'Historia de cada tarima, de la siembra al embarque.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-printer', pantallas: [
          { id: 'cul-reportes', nombre: 'Centro de reportes', icono: 'ti-report-analytics', descripcion: 'Todos los reportes del cultivo por área: costos, materiales, procesos, invernaderos, enfermedades, cosecha y calidad. Cada uno detallado, resumido y con gráficas; en PDF y Excel.' },
          { id: 'cul-rep-costos', nombre: 'Costos y finanzas', icono: 'ti-coins', descripcion: 'Ganancia por lote, presupuesto contra costo real, costos por rubro y etapa, compras y gastos, saldos por pagar y cobrar, pagos e inversiones.' },
          { id: 'cul-rep-materiales', nombre: 'Materiales e insumos', icono: 'ti-packages', descripcion: 'Movimiento consolidado, existencias, mínimos y vencimientos, Kardex con y sin costo, compras, consumos, traslados y mermas.' },
          { id: 'cul-rep-procesos', nombre: 'Producción y procesos', icono: 'ti-plant-2', descripcion: 'Producción consolidada, lotes, avance, labores hechas y atrasadas, procesos registrados y fertilización contra el plan.' },
          { id: 'cul-rep-invernaderos', nombre: 'Invernaderos, plantas y clima', icono: 'ti-building-tunnel', descripcion: 'Ocupación, costo y rendimiento por invernadero, plantas y su Kardex, traslados, salidas, clima fuera de rango y equipo.' },
          { id: 'cul-rep-enfermedades', nombre: 'Reportes de enfermedades', icono: 'ti-virus-search', descripcion: 'Plantas enfermas, incidencia, casos sin controlar, muestras y resultados, revisiones y tratamientos, por fechas, enfermedad, tipo de cultivo, invernadero, etapa y lote de producción. PDF y Excel.' },
          { id: 'cul-rep-cosecha', nombre: 'Cosecha, fruta y ventas', icono: 'ti-basket', descripcion: 'Rendimiento esperado y cosechado, cortes, existencia y Kardex de fruta, ventas, embarques y packing list.' },
          { id: 'cul-rep-calidad', nombre: 'Controles y calidad', icono: 'ti-checklist', descripcion: 'Controles de cada etapa y documentos de calidad, por fechas, etapa y lote.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'avicola',
    corto: 'Administración Avícola',
    color: 'ambar',
    nombre: 'Administración Avícola',
    icono: 'ti-egg',
    descripcion: 'Granja de postura: alimento propio, producción por galpón, clasificación del huevo, sanidad, ambiente, ventas, costos y ganancia.',
    grupos: [
      window.GRUPOS[0],
      { id: 'mantenimientos', nombre: 'Granja y aves', icono: 'ti-egg' },
      { id: 'servicios', nombre: 'Alimento y ventas', icono: 'ti-grain' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Productos', icono: 'ti-books', pantallas: [
          { id: 'avi-productos', nombre: 'Productos avícolas', icono: 'ti-egg', destacado: true, descripcion: 'Materias primas, alimento, medicinas, empaque y huevo por tamaño: define cada producto, con su costo y último proveedor.' },
          { id: 'avi-gallinas', nombre: 'Tipos de gallinas para venta', icono: 'ti-feather', destacado: true, descripcion: 'Pollita, polla, gallina en postura, de descarte y gallo: edad, peso, cómo se cobra y precio de cada tipo.' }
        ] },
        { subgrupo: 'Precios y clientes', icono: 'ti-tags', pantallas: [
          { id: 'avi-precios', nombre: 'Precios por tipo de cliente', icono: 'ti-tags', destacado: true, descripcion: 'Precio A, B y C de huevo, gallinas, concentrado y gallinaza: al vender se coloca solo según el tipo del cliente.' },
          { id: 'avi-clientes-tipo', nombre: 'Clientes y su tipo', icono: 'ti-users-group', descripcion: 'Cada cliente con su tipo A, B o C, su NIT y su teléfono.' }
        ] },
        { subgrupo: 'Granja', icono: 'ti-building-warehouse', pantallas: [
          { id: 'avi-galpones', nombre: 'Datos de los galpones', icono: 'ti-building-warehouse', descripcion: 'Galpones o galeras, su área, sistema y capacidad de aves.' },
          { id: 'avi-granjas', nombre: 'Granjas', icono: 'ti-map-pin', descripcion: 'Granjas donde están los galpones, su ubicación y responsable.' },
          { id: 'avi-procesos', nombre: 'Procesos y puntos de control', icono: 'ti-list-check', descripcion: 'Procesos internos y externos, cada cuánto se hacen y qué se revisa.' },
          { id: 'avi-razas', nombre: 'Líneas de aves', icono: 'ti-feather', descripcion: 'Raza o línea y el color de su huevo.' },
          { id: 'avi-curva', nombre: 'Curva de postura', icono: 'ti-chart-line', descripcion: 'Meta semanal de postura, alimento y peso del huevo.' },
          { id: 'avi-equipos', nombre: 'Equipos y sensores', icono: 'ti-cpu', descripcion: 'Sensores, ventiladores y comederos, con su próximo servicio.' }
        ] },
        { subgrupo: 'Alimento y sanidad', icono: 'ti-grain', pantallas: [
          { id: 'avi-insumos', nombre: 'Materias primas e insumos', icono: 'ti-grain', descripcion: 'Maíz fino, maíz quebrado, soya, núcleo, medicinas y empaque.' },
          { id: 'avi-concentrado-tipos', nombre: 'Tipos de concentrado', icono: 'ti-category', descripcion: 'Inicio, crecimiento, postura, engorde, medicado y otros.' },
          { id: 'avi-fases', nombre: 'Etapas de alimentación', icono: 'ti-stairs-up', descripcion: 'Semanas de cada etapa y lo mínimo que necesita su alimento.' },
          { id: 'avi-plan', nombre: 'Plan sanitario', icono: 'ti-vaccine', descripcion: 'Vacunas y visitas que se programan a cada parvada.' },
          { id: 'avi-enfermedades-base', nombre: 'Enfermedades de las aves', icono: 'ti-virus', descripcion: 'Guía de signos, prevención y qué hacer con cada enfermedad.' },
          { id: 'avi-formatos', nombre: 'Formatos de calidad avícola', icono: 'ti-clipboard-list', descripcion: 'Puntos, límites y frecuencia de cada documento de calidad.' }
        ] },
        { subgrupo: 'Venta y contabilidad', icono: 'ti-adjustments', pantallas: [
          { id: 'avi-tamanos', nombre: 'Tamaños de huevo', icono: 'ti-ruler-measure', descripcion: 'Mini, pequeño, mediano, grande y jumbo según su peso, con su precio.' },
          { id: 'avi-requisitos', nombre: 'Requisitos por destino', icono: 'ti-world-check', descripcion: 'Papeles que pide el mercado local, Centroamérica u otro país.' },
          { id: 'avi-parametros', nombre: 'Parámetros generales', icono: 'ti-adjustments', descripcion: 'Reglas de la granja y límites que generan avisos.' },
          { id: 'avi-cuentas', nombre: 'Cuentas contables', icono: 'ti-list-numbers', descripcion: 'Cuenta de cada concepto para generar las pólizas.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'avi-tipos-actividades', nombre: 'Tipos de actividades avícolas', icono: 'ti-category', descripcion: 'Producción de huevo, otras aves y alimento: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Granja', icono: 'ti-egg', pantallas: [
          { id: 'avi-tablero', nombre: 'Tablero de la granja', icono: 'ti-layout-dashboard', destacado: true, descripcion: 'Cada galpón de un vistazo, con sus avisos y lo que falta hacer hoy.' },
          { id: 'avi-diario', nombre: 'Registro diario', icono: 'ti-clipboard-plus', destacado: true, descripcion: 'Huevos, rotos, mortalidad, alimento y agua de cada galpón.' },
          { id: 'avi-huevos', nombre: 'Clasificación de huevo', icono: 'ti-ruler-measure', descripcion: 'Huevo por tamaño y peso, existencia y mermas.' },
          { id: 'avi-lotes', nombre: 'Parvadas y aves', icono: 'ti-feather', descripcion: 'Aves de cada galpón, traslados, descarte y cierre.' }
        ] },
        { subgrupo: 'Galpones avícolas', icono: 'ti-building-warehouse', pantallas: [
          { id: 'avi-naves', nombre: 'Galpones avícolas', icono: 'ti-building-warehouse', destacado: true, descripcion: 'Cada galpón con sus aves, descanso, procesos, sanidad, ambiente, costos y fotografías.' },
          { id: 'avi-ubicaciones', nombre: 'Ubicación y traslado de aves', icono: 'ti-arrows-transfer-down', descripcion: 'Dónde está cada parvada, ocupación, traslados e historial por galpón.' },
          { id: 'avi-bitacora', nombre: 'Bitácora de procesos', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Qué toca en cada galpón, registro por puntos y cumplimiento.' },
          { id: 'avi-inocuidad', nombre: 'Bioseguridad y calidad', icono: 'ti-shield-check', descripcion: 'Limpieza, bioseguridad, laboratorio, no conformidades y retiros.' },
          { id: 'avi-calidad', nombre: 'Documentos de calidad avícola', icono: 'ti-file-check', descripcion: 'Documentos de cada etapa que se llenan solos, su copia firmada y acciones correctivas.' },
          { id: 'avi-personal', nombre: 'Personal de los galpones', icono: 'ti-users-group', descripcion: 'Horas en cada galpón y nómina cargada a su costo.' },
          { id: 'avi-fotografias', nombre: 'Fotografías de los galpones', icono: 'ti-camera', descripcion: 'Galería de galpones, aves, equipos y sanidad.' }
        ] },
        { subgrupo: 'Cuidado de las aves', icono: 'ti-heartbeat', pantallas: [
          { id: 'avi-enfermedades', nombre: 'Enfermedades y muestras', icono: 'ti-virus', descripcion: 'Casos por galpón, muestras de laboratorio y guía para reconocerlas.' },
          { id: 'avi-sanidad', nombre: 'Sanidad y vacunas', icono: 'ti-vaccine', descripcion: 'Vacunas, tratamientos y visitas, con sus días de retiro.' },
          { id: 'avi-ambiente', nombre: 'Ambiente y equipos', icono: 'ti-temperature', descripcion: 'Temperatura, humedad, amoníaco y CO₂ de cada galpón, a mano o con sensores.' }
        ] }
      ],
      servicios: [
        { subgrupo: 'Planificación', icono: 'ti-calendar-stats', pantallas: [
          { id: 'avi-planificacion', nombre: 'Planificación de producción y venta', icono: 'ti-calendar-stats', destacado: true, descripcion: 'Cuánto se espera producir y vender en cada periodo, por galpón, tamaño y producto.' },
          { subgrupo: 'Asignación de Actividades', icono: 'ti-user-plus', abierto: true, pantallas: [
            { id: 'avi-kardex-actividades', nombre: 'Asignación por actividad', etiqueta: 'Tipo de Actividad', icono: 'ti-category', destacado: true, descripcion: 'Quién hizo cada actividad, de qué hora a qué hora, en qué galpón, lote y área, con sus recursos, costos y contabilización.' },
            { id: 'avi-asignacion-nave', nombre: 'Asignación por galpón', etiqueta: 'Galpones', icono: 'ti-building-warehouse', destacado: true, descripcion: 'Primero el galpón con su lote y sus áreas, después la actividad y al final el personal. Muestra quién está asignado en cada galpón.' },
            { id: 'avi-asignacion-persona', nombre: 'Asignación por persona', etiqueta: 'Personal Específico', icono: 'ti-user-check', destacado: true, descripcion: 'Elige a una persona o a todo el personal de producción, una o varias actividades y al final el galpón con sus áreas.' }
          ] }
        ] },
        { subgrupo: 'Alimento', icono: 'ti-grain', pantallas: [
          { id: 'avi-compras', nombre: 'Compras y gastos', icono: 'ti-shopping-cart', descripcion: 'Materias primas, aves, gastos e inversión de la granja.' },
          { id: 'avi-formulas', nombre: 'Fórmulas y mezclas', icono: 'ti-flask-2', descripcion: 'Alimento propio de cada etapa, su costo por quintal y su mezcla.' },
          { id: 'avi-concentrados', nombre: 'Concentrados: venta y Kardex', icono: 'ti-grain', destacado: true, descripcion: 'Concentrados por tipo: existencias, precio, venta y Kardex con y sin costo.' },
          { id: 'avi-inventario', nombre: 'Existencias y Kardex', icono: 'ti-packages', descripcion: 'Lo que hay en bodega, cuántos días alcanza y su Kardex.' }
        ] },
        { subgrupo: 'Ventas', icono: 'ti-cash-register', pantallas: [
          { id: 'avi-ventas', nombre: 'Ventas', icono: 'ti-cash-register', descripcion: 'Huevos por tamaño y tipo, gallinas, concentrados, materias primas y gallinaza.' },
          { id: 'avi-entregas', nombre: 'Entregas y comisiones', icono: 'ti-signature', destacado: true, descripcion: 'El cliente recibe con su firma o su huella en el celular; entregas y comisión de cada persona.' },
          { id: 'avi-despachos', nombre: 'Empaque y despacho', icono: 'ti-truck-delivery', descripcion: 'Guía de despacho en español e inglés, con cajas, pesos, transporte y papeles.' },
          { id: 'avi-saldos', nombre: 'Cobros y pagos', icono: 'ti-cash', descripcion: 'Lo que deben los clientes y lo que se debe a proveedores.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Cierre', icono: 'ti-calendar-check', pantallas: [
          { id: 'avi-cierre', nombre: 'Cierre de Producción', icono: 'ti-calendar-check', destacado: true, descripcion: 'Producción, gastos, ventas, cobros por forma y rentabilidad por galpón entre dos fechas.' },
          { id: 'avi-cierre-actividades', nombre: 'Cierre de Actividades', icono: 'ti-lock', destacado: true, descripcion: 'Un administrador cierra lo que hizo cada empleado en el día o entre dos fechas, por galpón y por persona.' }
        ] },
        { subgrupo: 'Inventario', icono: 'ti-clipboard-check', pantallas: [
          { id: 'avi-toma-fisica', nombre: 'Toma Física de Inventario', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Conteo de huevo, aves, alimento, empaque y medicina; muestra las diferencias y actualiza la existencia.' }
        ] },
        { subgrupo: 'Planificación', icono: 'ti-target-arrow', pantallas: [
          { id: 'avi-plan-ejecutado', nombre: 'Planificado contra ejecutado', icono: 'ti-target-arrow', destacado: true, descripcion: 'Lo planificado frente a lo producido y vendido: cumplimiento, diferencias y avance, por galpón y producto.' }
        ] },
        { subgrupo: 'Costos y ganancia', icono: 'ti-calculator', pantallas: [
          { id: 'avi-costos', nombre: 'Costos de producción', icono: 'ti-calculator', destacado: true, descripcion: 'Costo por galpón, concepto, tamaño de huevo y mes.' },
          { id: 'avi-calculo', nombre: 'Cálculo de costos avícolas', icono: 'ti-calculator', destacado: true, descripcion: 'Costo por parvada, galpón, etapa, alimento, medicinas, insumos, nóminas y otros gastos.' },
          { id: 'avi-finanzas', nombre: 'Finanzas por etapa', icono: 'ti-chart-histogram', descripcion: 'Costo, ingreso y resultado por etapa, galpón y parvada, y flujo por mes.' },
          { id: 'avi-inversiones', nombre: 'Inversiones y depreciación', icono: 'ti-building-warehouse', descripcion: 'Galpones, equipo y parvadas: costo, depreciación y valor en libros.' },
          { id: 'avi-ganancia', nombre: 'Ganancia neta avícola', icono: 'ti-trending-up', destacado: true, descripcion: 'De la venta a la ganancia neta: por galpón, ave, mes y escenario.' },
          { id: 'avi-calculo-ventas', nombre: 'Cálculo de ventas avícolas', icono: 'ti-cash-register', descripcion: 'Ventas por tamaño, galpón, cliente y mes, y calculadora de una venta.' },
          { id: 'avi-compras-ventas', nombre: 'Compras contra ventas avícolas', icono: 'ti-scale', descripcion: 'Lo comprado y lo vendido por mes, proveedor, producto y galpón.' }
        ] },
        { subgrupo: 'Contabilidad', icono: 'ti-book', pantallas: [
          { id: 'avi-contabilizar', nombre: 'Contabilización avícola', icono: 'ti-book-upload', descripcion: 'Póliza de compras, ventas, cobros, pagos y costos del mes.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Inventarios', icono: 'ti-packages', pantallas: [
          { id: 'avi-con-productos', nombre: 'Inventario de productos', icono: 'ti-egg', destacado: true, descripcion: 'Huevo por tamaño y color, y aves vivas por galpón.' },
          { id: 'avi-con-suministros', nombre: 'Inventario de suministros', icono: 'ti-building-warehouse', destacado: true, descripcion: 'Materia prima, alimento, medicinas, empaque y limpieza en bodega.' }
        ] },
        { subgrupo: 'Kardex', icono: 'ti-list-details', pantallas: [
          { id: 'avi-con-kardex', nombre: 'Kardex de producción', icono: 'ti-list-details', destacado: true, descripcion: 'Huevo y aves: lo que entró, salió y queda, por galpón.' },
          { id: 'avi-con-kardex-costos', nombre: 'Kardex con costos', icono: 'ti-report-money', descripcion: 'Entradas, salidas y saldo de cada producto, con su valor.' },
          { id: 'avi-con-kardex-sin-costos', nombre: 'Kardex sin costos', icono: 'ti-list-numbers', descripcion: 'El mismo kardex solo con cantidades, para el personal de bodega.' }
        ] },
        { subgrupo: 'Finanzas y nómina', icono: 'ti-cash', pantallas: [
          { id: 'avi-con-operaciones', nombre: 'Operaciones financieras', icono: 'ti-arrows-exchange', destacado: true, descripcion: 'Compras, ventas, cobros, pagos y operaciones especiales, con su póliza, su banco, su saldo y su IVA.' },
          { id: 'avi-con-nominas', nombre: 'Nóminas aplicadas', icono: 'ti-users', destacado: true, descripcion: 'Cada nómina de la granja, a qué se cargó, su póliza y su pago, por empleado y por destino.' }
        ] },
        { subgrupo: 'Análisis', icono: 'ti-chart-bar', pantallas: [
          { id: 'avi-rendimiento', nombre: 'Rendimiento por galpón', icono: 'ti-chart-bar', descripcion: 'Compara galpones y aves contra su curva y por lo que dejan.' },
          { id: 'avi-proyeccion', nombre: 'Proyección y descarte', icono: 'ti-chart-arrows-vertical', descripcion: 'Producción esperada, materia prima por comprar y cuándo vender las gallinas.' },
          { id: 'avi-trazabilidad', nombre: 'Trazabilidad del huevo', icono: 'ti-route', descripcion: 'De qué galpón y parvada salió cada venta, y a quién avisar en un retiro.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-printer', pantallas: [
          { id: 'avi-reportes', nombre: 'Reportes avícolas', icono: 'ti-report', descripcion: 'Producción, galpones, procesos, sanidad, personal, existencias, ventas y costos.' }
        ] },
        { subgrupo: 'Reportes por tema', icono: 'ti-report-analytics', pantallas: [
          { id: 'avi-rep-costos', nombre: 'Reportes de costos avícolas', icono: 'ti-report-money', descripcion: 'Costo por galpón, resumen por mes, compras y cuentas por cobrar.' },
          { id: 'avi-rep-materiales', nombre: 'Reportes de alimento y materiales', icono: 'ti-grain', descripcion: 'Consumo, mezclas, existencia de bodega y compras.' },
          { id: 'avi-rep-procesos', nombre: 'Reportes de producción y procesos', icono: 'ti-clipboard-data', descripcion: 'Producción, bitácora, procesos que tocan y horas del personal.' },
          { id: 'avi-rep-naves', nombre: 'Reportes de galpones y aves', icono: 'ti-building-warehouse', descripcion: 'Ocupación, descanso, producción por galpón y salida de aves.' },
          { id: 'avi-rep-sanidad', nombre: 'Reportes de sanidad', icono: 'ti-vaccine', descripcion: 'Vacunas, enfermedades, muestras y mortalidad.' },
          { id: 'avi-rep-ventas', nombre: 'Reportes de huevo y ventas', icono: 'ti-cash-register', descripcion: 'Clasificación, existencia de huevo, ventas y cobros.' },
          { id: 'avi-rep-calidad', nombre: 'Reportes de calidad y despacho', icono: 'ti-file-check', descripcion: 'Documentos emitidos, por llenar, acciones correctivas y despachos.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'concentrados',
    corto: 'Administración de Concentrados',
    color: 'oliva',
    nombre: 'Administración de Concentrados',
    icono: 'ti-building-factory-2',
    descripcion: 'Planta de alimento para gallinas, caballos, perros y otras especies: recepción, silos, fórmulas, producción por fases, calidad, purgas, empaque, despacho y costos.',
    grupos: [
      window.GRUPOS[0],
      { id: 'mantenimientos', nombre: 'Planta y producción', icono: 'ti-blender' },
      { id: 'servicios', nombre: 'Calidad, salida y venta', icono: 'ti-truck-delivery' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Producto', icono: 'ti-paw', pantallas: [
          { id: 'con-productos', nombre: 'Productos de concentrados', icono: 'ti-books', destacado: true, descripcion: 'Granos, harinas, aditivos, líquidos, empaque y concentrado terminado: define cada producto, con su costo y último proveedor.' },
          { id: 'con-formulas-catalogo', nombre: 'Fórmulas de Concentrados', icono: 'ti-flask-2', destacado: true, descripcion: 'Cuánto lleva cada concentrado: 6 de gallina, de la pollita a la postura, 1 de caballo y 1 mixto, con lo que aportan y su fuente.' },
          { id: 'con-especies', nombre: 'Especies', icono: 'ti-paw', descripcion: 'Gallinas, caballos, perros y otras, con su presentación y su cuidado principal.' },
          { id: 'con-etapas', nombre: 'Especificaciones por etapa', icono: 'ti-ruler-measure', descripcion: 'Proteína, humedad, partícula y micotoxinas que debe cumplir cada alimento.' },
          { id: 'con-tipos', nombre: 'Tipos de concentrado', icono: 'ti-category', descripcion: 'Inicio, crecimiento, postura, mantenimiento, medicado y otros.' },
          { id: 'con-insumos', nombre: 'Materias primas y productos', icono: 'ti-grain', descripcion: 'Granos, harinas, aditivos, líquidos, empaque y producto terminado.' },
          { id: 'con-materias', nombre: 'Fichas de materia prima', icono: 'ti-id', descripcion: 'Humedad, impureza y micotoxinas máximas, alérgenos y especies prohibidas.' }
        ] },
        { subgrupo: 'Precios y clientes', icono: 'ti-tags', pantallas: [
          { id: 'con-precios', nombre: 'Precios por tipo de cliente', icono: 'ti-tags', destacado: true, descripcion: 'Precio A, B y C de cada concentrado y materia prima: al vender se coloca solo según el tipo del cliente.' },
          { id: 'con-clientes-tipo', nombre: 'Clientes y su tipo', icono: 'ti-users-group', descripcion: 'Cada cliente con su tipo A, B o C, su NIT y su teléfono.' }
        ] },
        { subgrupo: 'Planta y reglas', icono: 'ti-building-factory-2', pantallas: [
          { id: 'con-lineas', nombre: 'Líneas de producción', icono: 'ti-route-2', descripcion: 'Qué especies produce cada línea y si es exclusiva o compartida.' },
          { id: 'con-equipos', nombre: 'Equipos de la planta', icono: 'ti-settings', descripcion: 'Tolvas, cribas, imanes, molinos, mezcladoras y más, con su servicio y calibración.' },
          { id: 'con-silos', nombre: 'Silos y bodegas', icono: 'ti-cylinder', descripcion: 'Dónde se guardan granos, harinas, aditivos, líquidos y sacos.' },
          { id: 'con-reglas', nombre: 'Reglas entre especies', icono: 'ti-arrows-shuffle', descripcion: 'Purga o limpieza que se exige al cambiar de una especie a otra.' },
          { id: 'con-tipos-actividades', nombre: 'Tipos de actividades de la planta', icono: 'ti-category-2', descripcion: 'Recepción, producción, calidad, empaque y limpieza: qué comprende cada tipo y qué actividades lo usan.' }
        ] },
        { subgrupo: 'Parámetros', icono: 'ti-adjustments', pantallas: [
          { id: 'con-parametros', nombre: 'Parámetros de la planta', icono: 'ti-adjustments', descripcion: 'Tolerancias, temperaturas, tiempos y merma que generan avisos.' },
          { id: 'con-cuentas', nombre: 'Cuentas contables', icono: 'ti-list-numbers', descripcion: 'Cuenta de cada concepto para generar las pólizas.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Planificación', icono: 'ti-calendar-stats', pantallas: [
          { id: 'con-planificacion', nombre: 'Planificación de producción y venta', icono: 'ti-calendar-stats', destacado: true, descripcion: 'Cuántos quintales se espera producir y vender en cada periodo, por línea y producto.' },
          { subgrupo: 'Asignación de Actividades', icono: 'ti-user-plus', abierto: true, pantallas: [
            { id: 'con-kardex-actividades', nombre: 'Asignación por actividad', etiqueta: 'Tipo de Actividad', icono: 'ti-category', destacado: true, descripcion: 'Quién hizo cada actividad, de qué hora a qué hora, en qué línea, lote y área, con sus recursos, costos y contabilización.' },
            { id: 'con-asignacion-linea', nombre: 'Asignación por línea', etiqueta: 'Líneas de producción', icono: 'ti-route-2', destacado: true, descripcion: 'Primero la línea de producción con su lote y sus áreas, después la actividad y al final el personal. Muestra quién está asignado en cada línea.' },
            { id: 'con-asignacion-persona', nombre: 'Asignación por persona', etiqueta: 'Personal Específico', icono: 'ti-user-check', destacado: true, descripcion: 'Elige a una persona o a todo el personal de producción, una o varias actividades y al final la línea con sus áreas.' }
          ] },
          { id: 'con-registrar-actividades', nombre: 'Registrar actividades', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Actividades asignadas entre dos fechas, para registrar lo que se hizo con los valores que pide cada una.' },
          { id: 'con-plan-ejecutado', nombre: 'Planificado contra ejecutado', icono: 'ti-target-arrow', destacado: true, descripcion: 'Lo planificado frente a lo producido y vendido: cumplimiento, diferencias y avance, por línea y producto.' }
        ] },
        { subgrupo: 'Recepción y almacenamiento', icono: 'ti-truck-loading', pantallas: [
          { id: 'con-tablero', nombre: 'Tablero de la planta', icono: 'ti-layout-dashboard', destacado: true, descripcion: 'Todo el proceso de un vistazo, con sus avisos y lo que falta hacer hoy.' },
          { id: 'con-recepcion', nombre: 'Recepción, limpieza y secado', icono: 'ti-truck-loading', destacado: true, descripcion: 'Peso, muestra, criba, imán, secado y silo de cada camión.' },
          { id: 'con-almacen', nombre: 'Existencia en silos y bodegas', icono: 'ti-cylinder', descripcion: 'Qué hay en cada silo, de qué lote, su temperatura y sus plagas.' }
        ] },
        { subgrupo: 'Producción', icono: 'ti-blender', pantallas: [
          { id: 'con-formulas', nombre: 'Fórmulas por especie', icono: 'ti-flask-2', descripcion: 'Receta de cada alimento, su costo y su aporte.' },
          { id: 'con-ordenes', nombre: 'Órdenes de producción', icono: 'ti-blender', destacado: true, descripcion: 'Cada lote paso a paso: pesaje, molienda, mezclado y lo que pide su forma.' },
          { id: 'con-fases', nombre: 'Bitácora de fases', icono: 'ti-list-check', descripcion: 'Lo que se midió en cada fase, desviaciones y precisión al pesar.' },
          { id: 'con-limpiezas', nombre: 'Purgas y limpiezas', icono: 'ti-spray', destacado: true, descripcion: 'Registro por lote que evita la contaminación entre especies.' }
        ] }
      ],
      servicios: [
        { subgrupo: 'Calidad y salida', icono: 'ti-microscope', pantallas: [
          { id: 'con-calidad', nombre: 'Calidad e inocuidad', icono: 'ti-microscope', destacado: true, descripcion: 'Humedad, proteína, grasa, micotoxinas y bacterias; libera o retiene el lote.' },
          { id: 'con-empaque', nombre: 'Empaque y etiquetado', icono: 'ti-package', descripcion: 'Sacos por lote, sello, etiqueta por especie y vencimiento.' },
          { id: 'con-despacho', nombre: 'Despacho y rotación', icono: 'ti-truck-delivery', destacado: true, descripcion: 'Sale primero lo que vence antes, con cliente, piloto y vehículo.' }
        ] },
        { subgrupo: 'Compra y venta', icono: 'ti-cash-register', pantallas: [
          { id: 'con-compras', nombre: 'Compras y gastos', icono: 'ti-shopping-cart', descripcion: 'Materias primas, gastos e inversión de la planta.' },
          { id: 'con-venta', nombre: 'Venta y Kardex de concentrados', icono: 'ti-grain', descripcion: 'Existencias por tipo, precio, venta por saco, quintal o libra y Kardex.' },
          { id: 'con-ventas', nombre: 'Ventas', icono: 'ti-cash-register', descripcion: 'Todas las ventas de la planta, con su cobro y su factura.' },
          { id: 'con-saldos', nombre: 'Cobros y pagos', icono: 'ti-cash', descripcion: 'Lo que deben los clientes y lo que se debe a proveedores.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Cierre', icono: 'ti-calendar-check', pantallas: [
          { id: 'con-cierre-actividades', nombre: 'Cierre de Actividades', icono: 'ti-lock', destacado: true, descripcion: 'Un administrador cierra lo que hizo cada empleado en el día o entre dos fechas, por línea y por persona.' }
        ] },
        { subgrupo: 'Inventario', icono: 'ti-clipboard-check', pantallas: [
          { id: 'con-toma-fisica', nombre: 'Toma Física de Inventario', icono: 'ti-clipboard-check', destacado: true, descripcion: 'Conteo de materias primas y concentrados por silo y bodega; muestra las diferencias y actualiza la existencia.' }
        ] },
        { subgrupo: 'Costos y contabilidad', icono: 'ti-calculator', pantallas: [
          { id: 'con-costos', nombre: 'Costos por lote', icono: 'ti-calculator', destacado: true, descripcion: 'Materia prima, mano de obra, proceso, merma y margen de cada lote, producto y especie.' },
          { id: 'con-contabilizar', nombre: 'Contabilización de concentrados', icono: 'ti-book-upload', descripcion: 'Póliza de compras, ventas, cobros, pagos y costos del mes.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Consultas', icono: 'ti-file-search', pantallas: [
          { id: 'con-trazabilidad', nombre: 'Trazabilidad de lotes', icono: 'ti-route', destacado: true, descripcion: 'Del proveedor al cliente y de regreso, y a quién avisar en un retiro.' },
          { id: 'con-inventario', nombre: 'Existencias y Kardex', icono: 'ti-packages', descripcion: 'Lo que hay en bodega con su valor y su Kardex.' },
          { id: 'con-operaciones', nombre: 'Operaciones financieras', icono: 'ti-arrows-exchange', descripcion: 'Compras, ventas, cobros y pagos, con su póliza, su banco, su saldo y su IVA.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-printer', pantallas: [
          { id: 'con-reportes', nombre: 'Reportes de la planta', icono: 'ti-report-analytics', destacado: true, descripcion: 'Recepción, silos, producción, calidad, despacho, costos y trazabilidad.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'almacenes',
    corto: 'Almacenes y Logística',
    color: 'pizarra',
    nombre: 'Almacenes y Logística',
    icono: 'ti-building-warehouse',
    descripcion: 'Recepción, ubicaciones, recolección, fletes marítimos, aéreos y terrestres, cobro del servicio y portal para clientes.',
    grupos: [
      window.GRUPOS[0],
      { id: 'mantenimientos', nombre: 'Operación diaria', icono: 'ti-forklift' },
      { id: 'servicios', nombre: 'Salidas y transporte', icono: 'ti-truck-delivery' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Almacén', icono: 'ti-building-warehouse', pantallas: [
          { id: 'alm-ubicaciones', nombre: 'Ubicaciones y zonas', icono: 'ti-map-pin', descripcion: 'Pasillos, estantes y zonas de recepción, calidad, retención, recolección y despacho.' },
          { id: 'alm-articulos', nombre: 'Artículos del almacén', icono: 'ti-box', descripcion: 'Cómo sale cada producto, su lote, serie, medidas, mínimos y punto de compra.' },
          { id: 'alm-tipos-actividades', nombre: 'Tipos de actividades del almacén', icono: 'ti-category-2', descripcion: 'Clases de trabajo del almacén que se asignan y se pagan en Nóminas.' }
        ] },
        { subgrupo: 'Reglas y cobro', icono: 'ti-git-branch', pantallas: [
          { id: 'alm-reglas', nombre: 'Reglas de asignación y precios', icono: 'ti-git-branch', descripcion: 'Dónde se guarda cada producto y a qué precio se vende.' },
          { id: 'alm-tarifas', nombre: 'Tarifas del servicio', icono: 'ti-receipt-2', descripcion: 'Cuánto se cobra por recibir, guardar, preparar y embarcar.' },
          { id: 'alm-parametros', nombre: 'Parámetros del almacén', icono: 'ti-adjustments', descripcion: 'Automatización, avisos, cobro y cuentas contables.' }
        ] },
        { subgrupo: 'Carga y fletes', icono: 'ti-ship', pantallas: [
          { id: 'alm-fl-tarifas', nombre: 'Tarifas de flete', icono: 'ti-route-2', descripcion: 'Costo y venta por ruta, transportista, contenedor o peso, con su vigencia.' },
          { id: 'alm-fl-itinerarios', nombre: 'Itinerarios de viaje', icono: 'ti-calendar-time', descripcion: 'Salidas, cortes, llegadas y espacio disponible de cada viaje.' },
          { id: 'alm-fl-catalogos', nombre: 'Catálogos de carga', icono: 'ti-world-pin', descripcion: 'Puertos, transportistas, agentes, contenedores, conceptos, eventos y personas restringidas.' },
          { id: 'alm-dl-reglas', nombre: 'Documentos exigidos por ley', icono: 'ti-gavel', descripcion: 'Qué documento pide cada embarque en Guatemala, en qué etapa, su plazo y su base legal.' },
          { id: 'alm-dl-licencias', nombre: 'Licencias y registros', icono: 'ti-license', descripcion: 'Registros, seguros y licencias de la empresa, clientes, transportistas, pilotos y vehículos, con su vencimiento.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Operación diaria', icono: 'ti-forklift', pantallas: [
          { id: 'alm-tablero', nombre: 'Tablero del almacén', icono: 'ti-layout-dashboard', descripcion: 'Lo que hay por recibir, guardar, recolectar y entregar hoy.' },
          { id: 'alm-recepcion', nombre: 'Entrantes y recibos', icono: 'ti-truck-loading', descripcion: 'Mercadería por llegar y recibida, con lote, paleta, medidas y costo completo.' },
          { id: 'alm-tareas', nombre: 'Tareas del almacén', icono: 'ti-checklist', descripcion: 'Trabajo del personal y de los conductores, con escáner, firma y fotografía.' }
        ] },
        { subgrupo: 'Inventario', icono: 'ti-packages', pantallas: [
          { id: 'alm-existencias', nombre: 'Existencias por ubicación', icono: 'ti-packages', descripcion: 'Qué hay, dónde está, de quién es y cuándo vence.' },
          { id: 'alm-vehiculos', nombre: 'Vehículos por VIN', icono: 'ti-car', descripcion: 'Ingreso, ubicación y documentos de vehículos por su VIN.' }
        ] },
        { subgrupo: 'Carga y fletes', icono: 'ti-ship', pantallas: [
          { id: 'alm-fl-tablero', nombre: 'Tablero de embarques', icono: 'ti-world', descripcion: 'Cotizaciones, reservas, llegadas, contenedores y tareas del día.' },
          { id: 'alm-dl-control', nombre: 'Control de documentos legales', icono: 'ti-gavel', destacado: true, descripcion: 'Qué falta, qué está atrasado y qué hay que revisar en cada embarque.' }
        ] }
      ],
      servicios: [
        { subgrupo: 'Salidas', icono: 'ti-package-export', pantallas: [
          { id: 'alm-ordenes', nombre: 'Órdenes de salida', icono: 'ti-clipboard-list', descripcion: 'Pedidos por surtir, creados aquí, en línea o desde una cotización.' },
          { id: 'alm-embarques', nombre: 'Embarques y entregas', icono: 'ti-truck-delivery', descripcion: 'Órdenes agrupadas por viaje, manifiesto, entrega y liquidación en un paso.' },
          { id: 'alm-recolecciones', nombre: 'Recolecciones y traslados', icono: 'ti-truck-return', descripcion: 'Carga que se recoge donde el cliente, con conductor asignado.' }
        ] },
        { subgrupo: 'Carga y fletes', icono: 'ti-ship', pantallas: [
          { id: 'alm-fl-cotizaciones', nombre: 'Cotizaciones de flete', icono: 'ti-file-invoice', descripcion: 'Precio por ruta con las tarifas vigentes, comparando transportistas.' },
          { id: 'alm-fl-reservas', nombre: 'Reservas de espacio', icono: 'ti-calendar-check', descripcion: 'Espacio pedido y confirmado en cada viaje.' },
          { id: 'alm-fl-operaciones', nombre: 'Embarques internacionales y de carga', icono: 'ti-ship', descripcion: 'Embarques marítimos, aéreos y terrestres: directos, máster y casas.' },
          { id: 'alm-fl-contenedores', nombre: 'Control de contenedores', icono: 'ti-container', descripcion: 'Días libres, demora, devolución y plan de carga.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Inventario', icono: 'ti-refresh-dot', pantallas: [
          { id: 'alm-reabasto', nombre: 'Reabastecimiento automático', icono: 'ti-refresh-dot', descripcion: 'Llena las ubicaciones de recolección y sugiere qué comprar.' },
          { id: 'alm-conteos', nombre: 'Conteos físicos y cíclicos', icono: 'ti-clipboard-check', descripcion: 'Conteo con escáner y ajuste de diferencias.' }
        ] },
        { subgrupo: 'Cobro y clientes', icono: 'ti-receipt-2', pantallas: [
          { id: 'alm-cobros', nombre: 'Cobros del almacén', icono: 'ti-receipt-2', descripcion: 'Cargos, almacenaje, facturas recurrentes, pagos y pólizas.' },
          { id: 'alm-portal', nombre: 'Portal del cliente', icono: 'ti-device-mobile-share', descripcion: 'Enlaces para que cada cliente vea su mercadería, sus entregas y sus cobros.' }
        ] },
        { subgrupo: 'Carga y fletes', icono: 'ti-ship', pantallas: [
          { id: 'alm-fl-costos', nombre: 'Costos de los embarques', icono: 'ti-coins', descripcion: 'Lo que se debe a transportistas, agentes y vendedores por cada embarque.' }
        ] },
        { subgrupo: 'Integraciones', icono: 'ti-plug-connected', pantallas: [
          { id: 'alm-integraciones', nombre: 'EDI y QuickBooks', icono: 'ti-plug-connected', descripcion: 'Archivos EDI X12, CSV y QuickBooks Online.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Consultas', icono: 'ti-file-search', pantallas: [
          { id: 'alm-kardex', nombre: 'Kardex por ubicación', icono: 'ti-list-details', descripcion: 'Entradas, salidas y saldo de cada producto.' },
          { id: 'alm-trazabilidad', nombre: 'Trazabilidad de lotes y series', icono: 'ti-route', descripcion: 'De dónde vino, dónde está y a quién salió.' },
          { id: 'alm-conciliacion', nombre: 'Almacén contra inventario general', icono: 'ti-scale', descripcion: 'Diferencias entre las ubicaciones y el inventario de la bodega.' },
          { id: 'alm-enlaces', nombre: 'Integración con el financiero', icono: 'ti-topology-star-3', destacado: true, descripcion: 'Qué ya está enlazado y qué falta en cada módulo, de Administración a Inventarios.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-chart-bar', pantallas: [
          { id: 'alm-reportes', nombre: 'Reportes del almacén', icono: 'ti-chart-bar', descripcion: 'Cumplimiento, entrantes, antigüedad, rotación y productividad.' },
          { id: 'alm-fl-utilidad', nombre: 'Utilidad por embarque', icono: 'ti-trending-up', descripcion: 'Venta, costo y margen por embarque, cliente, ruta, transportista y vendedor.' },
          { id: 'alm-dl-cumplimiento', nombre: 'Cumplimiento documental', icono: 'ti-report-analytics', descripcion: 'Cumplimiento por documento, cliente y entidad, declaraciones, tributos, autorizaciones y archivo.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'lotificaciones',
    corto: 'Lotificaciones',
    color: 'oliva',
    nombre: 'Lotificaciones',
    icono: 'ti-map-2',
    descripcion: 'Venta de lotes y casas, contratos con su plan de pagos, recibos, servicios y su contabilización.',
    grupos: [
      window.GRUPOS[0],
      { id: 'mantenimientos', nombre: 'Venta de lotes y casas', icono: 'ti-home-dollar' },
      { id: 'servicios', nombre: 'Servicios', icono: 'ti-droplet' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Estructura', icono: 'ti-sitemap', pantallas: [
          { id: 'lot-estructura', nombre: 'Estructura de la organización', icono: 'ti-sitemap', descripcion: 'Constructoras, proyectos y fases, con sus cuentas, mora y meses de corte.' },
          { id: 'lot-tipos-casa', nombre: 'Tipos de casas e inmuebles', icono: 'ti-home', descripcion: 'Modelos de casa y lotes que se venden.' }
        ] },
        { subgrupo: 'Servicios', icono: 'ti-droplet', pantallas: [
          { id: 'lot-tipos-servicio', nombre: 'Tipos de servicios', icono: 'ti-droplet', descripcion: 'Agua, basura, mantenimiento y otros servicios mensuales.' },
          { id: 'lot-tarifas', nombre: 'Tarifas de servicios', icono: 'ti-receipt-2', descripcion: 'Valor mensual, consumo incluido y precio del exceso.' },
          { id: 'lot-mora', nombre: 'Porcentajes de mora', icono: 'ti-percentage', descripcion: 'Mora mensual de los servicios y su vigencia.' },
          { id: 'lot-reconexion', nombre: 'Montos de reconexión', icono: 'ti-plug-connected', descripcion: 'Cobro por reconectar el servicio y su vigencia.' },
          { id: 'lot-cobros-adicionales', nombre: 'Cobros adicionales', icono: 'ti-file-plus', descripcion: 'Otros cobros que se hacen al cliente.' }
        ] },
        { subgrupo: 'Ventas', icono: 'ti-home-dollar', pantallas: [
          { id: 'lot-vendedores', nombre: 'Vendedores', icono: 'ti-user-star', descripcion: 'Personas que venden y su comisión.' },
          { id: 'lot-motivos', nombre: 'Motivos de anulación', icono: 'ti-ban', descripcion: 'Razones para anular o devolver un pago.' },
          { id: 'lot-conceptos-desembolso', nombre: 'Conceptos de desembolso', icono: 'ti-building-bank', descripcion: 'Lo que trae el desembolso del banco.' },
          { id: 'lot-estados-fha', nombre: 'Estados del expediente FHA', icono: 'ti-file-certificate', descripcion: 'Etapas del trámite del FHA.' }
        ] },
        { subgrupo: 'Parámetros', icono: 'ti-adjustments', pantallas: [
          { id: 'lot-parametros', nombre: 'Parámetros generales', icono: 'ti-adjustments', descripcion: 'Series, IVA, días de pago y contabilización.' },
          { id: 'lot-cuentas', nombre: 'Cuentas contables', icono: 'ti-list-numbers', descripcion: 'Cuenta de cada concepto para generar las partidas.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'lot-tipos-actividades', nombre: 'Tipos de actividades de lotificaciones', icono: 'ti-category', descripcion: 'Obra, venta, cobros y servicios: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Venta de lotes y casas', icono: 'ti-home-dollar', pantallas: [
          { id: 'lot-clientes', nombre: 'Clientes', icono: 'ti-users', descripcion: 'Ficha de cada cliente con sus contratos, recibos y servicios.' },
          { id: 'lot-lotes', nombre: 'Lotes', icono: 'ti-map', descripcion: 'Medidas, valor, registro, servicios y estado de cada lote.' },
          { id: 'lot-contratos', nombre: 'Contratos', icono: 'ti-file-text', descripcion: 'Contratos con su plan de pagos, recibos, facturas y expediente FHA.' },
          { id: 'lot-recibos', nombre: 'Recibos de contratos', icono: 'ti-receipt', descripcion: 'Pagos de contratos: aplicar, revertir, depositar y anular.' },
          { id: 'lot-desembolsos', nombre: 'Desembolsos bancarios', icono: 'ti-building-bank', descripcion: 'Desembolsos del banco que financia al cliente.' },
          { id: 'lot-propuestas', nombre: 'Propuestas de compra-venta', icono: 'ti-file-description', descripcion: 'Reserva y enganche de una casa, codeudores, venta y desistimiento.' },
          { id: 'lot-recibos-propuestas', nombre: 'Recibos de propuestas', icono: 'ti-receipt', descripcion: 'Pagos de reserva y enganche, y sus devoluciones.' },
          { id: 'lot-control-estados', nombre: 'Control de estados', icono: 'ti-checklist', descripcion: 'Mercadeo, crédito, técnica, desgravamen y banco de cada propuesta.' }
        ] }
      ],
      servicios: [
        { subgrupo: 'Servicios', icono: 'ti-droplet', pantallas: [
          { id: 'lot-lecturas', nombre: 'Consumos y lecturas de contador', icono: 'ti-gauge', descripcion: 'Consumo del mes de cada lote, una por una o desde un archivo.' },
          { id: 'lot-cobros', nombre: 'Cobros del mes y facturación', icono: 'ti-calendar-dollar', descripcion: 'Servicios, exceso, mora y reconexión del mes, y sus facturas.' },
          { id: 'lot-recibos-servicios', nombre: 'Recibos de servicios', icono: 'ti-receipt', descripcion: 'Pagos de los servicios de los lotes.' },
          { id: 'lot-boletas', nombre: 'Carga de boletas de pago', icono: 'ti-file-import', descripcion: 'Boletas del banco que crean sus recibos y depósitos.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Procesos', icono: 'ti-settings', pantallas: [
          { id: 'lot-anulacion', nombre: 'Anulación de pagos', icono: 'ti-ban', descripcion: 'Anula recibos, devuelve pagos o anula el contrato completo.' },
          { id: 'lot-contabilizar', nombre: 'Contabilización', icono: 'ti-book-upload', descripcion: 'Partida de cada factura, recibo, desembolso y anulación.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Consultas', icono: 'ti-file-search', pantallas: [
          { id: 'lot-historial', nombre: 'Historial de lotes', icono: 'ti-history', descripcion: 'Todo lo ocurrido en cada lote y sus clientes anteriores.' },
          { id: 'lot-cuenta-servicios', nombre: 'Cuenta corriente de servicios', icono: 'ti-notebook', descripcion: 'Cargos, abonos y saldo de los servicios de cada lote.' },
          { id: 'lot-facturas', nombre: 'Facturas y notas de crédito', icono: 'ti-file-invoice', descripcion: 'Documentos de venta y de servicios, y su número electrónico.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report-analytics', pantallas: [
          { id: 'lot-reportes', nombre: 'Reportes de lotificaciones', icono: 'ti-report-analytics', descripcion: 'Estados de cuenta, lotes, saldos, cuotas pendientes, proyección, pagos y servicios.' }
        ] }
      ]
    },
    opciones: { ayuda: ['Manual del módulo', 'Preguntas frecuentes'] }
  },
  {
    id: 'creditos',
    corto: 'Créditos Cooperativa',
    color: 'rosa',
    nombre: 'Créditos Cooperativa',
    icono: 'ti-pig-money',
    descripcion: 'Asociados, créditos, cartera, ahorros a plazo, recibos y su contabilización.',
    grupos: [
      ...window.GRUPOS.slice(0, 2),
      { id: 'mantenimientos', nombre: 'Operaciones', icono: 'ti-briefcase' },
      { id: 'ahorros', nombre: 'Ahorros', icono: 'ti-pig-money' },
      window.GRUPOS.find((g) => g.id === 'procesos'),
      { id: 'consultas', nombre: 'Consultas', icono: 'ti-file-search' },
      window.GRUPOS.find((g) => g.id === 'reportes'),
      { id: 'propiedades', nombre: 'Gestión de Propiedades', icono: 'ti-building-estate' },
      window.GRUPOS.find((g) => g.id === 'ayuda')
    ],
    subgrupos: {
      catalogos: [
        { subgrupo: 'Créditos', icono: 'ti-report-money', pantallas: [
          { id: 'cre-tipos', nombre: 'Tipos de crédito', icono: 'ti-category', descripcion: 'Clases de crédito que se ofrecen y la amortización que proponen.' },
          { id: 'cre-destinos', nombre: 'Destinos', icono: 'ti-target', descripcion: 'Para qué se usa el dinero del crédito.' },
          { id: 'cre-tipos-garantia', nombre: 'Tipos de garantía', icono: 'ti-shield-check', descripcion: 'Respaldo del crédito: fiduciaria, hipotecaria, prendaria.' },
          { id: 'cre-amortizaciones', nombre: 'Tipos de amortización', icono: 'ti-stairs-down', descripcion: 'Cómo se calculan las cuotas: interés y capital al final, cuota nivelada o capital fijo.' },
          { id: 'cre-dimensionales', nombre: 'Dimensionales de tiempo', icono: 'ti-calendar-time', descripcion: 'Plazos con sus cuotas, interés anual y mora anual.' },
          { id: 'cre-carteras', nombre: 'Tipos de cartera', icono: 'ti-wallet', descripcion: 'Carteras de cobro, su clase y quién las atiende.' },
          { id: 'cre-sectores', nombre: 'Sectores', icono: 'ti-map-2', descripcion: 'Zonas en las que se agrupan los créditos.' },
          { id: 'cre-tipos-evento', nombre: 'Tipos de evento', icono: 'ti-calendar-event', descripcion: 'Clases de gestión que se anotan en el seguimiento.' },
          { id: 'cre-papeleria', nombre: 'Tipos de papelería', icono: 'ti-files', descripcion: 'Documentos del expediente del asociado.' }
        ] },
        { subgrupo: 'Personas', icono: 'ti-users', pantallas: [
          { id: 'cre-colaboradores', nombre: 'Colaboradores externos', icono: 'ti-user-share', descripcion: 'Asesores que refieren créditos y su comisión.' },
          { id: 'cre-notarios', nombre: 'Notarios', icono: 'ti-writing-sign', descripcion: 'Notarios que hacen las escrituras y contratos.' },
          { id: 'cre-parentescos', nombre: 'Parentescos', icono: 'ti-users-group', descripcion: 'Parentescos de beneficiarios y referencias.' },
          { id: 'cre-profesiones', nombre: 'Profesiones u oficios', icono: 'ti-school', descripcion: 'Profesiones u oficios de los asociados.' },
          { id: 'cre-puestos', nombre: 'Puestos de trabajo', icono: 'ti-briefcase', descripcion: 'Puestos de quienes administran las carteras.' }
        ] },
        { subgrupo: 'Ahorros', icono: 'ti-pig-money', pantallas: [
          { id: 'aho-planes', nombre: 'Planes de ahorro', icono: 'ti-chart-arrows-vertical', descripcion: 'Capital de cada plan y su tasa anual según el plazo.' },
          { id: 'aho-penalizaciones', nombre: 'Penalizaciones', icono: 'ti-alert-octagon', descripcion: 'Descuentos por retirar un certificado antes de su vencimiento.' },
          { id: 'aho-tipos-cuenta', nombre: 'Tipos de cuenta', icono: 'ti-book-2', descripcion: 'Clases de cuenta de ahorro y sus siglas.' }
        ] },
        { subgrupo: 'Parámetros', icono: 'ti-adjustments', pantallas: [
          { id: 'cre-parametros', nombre: 'Parámetros generales', icono: 'ti-adjustments', descripcion: 'Días de gracia, base de la mora, series de recibos, pago inicial y mínimo de certificados.' },
          { id: 'cre-cuentas', nombre: 'Cuentas contables', icono: 'ti-list-numbers', descripcion: 'Cuenta de cada concepto para generar las partidas.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'cre-tipos-actividades', nombre: 'Tipos de actividades de créditos', icono: 'ti-category', descripcion: 'Atención al asociado, otorgamiento, recuperación y cartera: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Registros', icono: 'ti-edit', pantallas: [
          { id: 'cre-cotizaciones', nombre: 'Cotizaciones', icono: 'ti-calculator', descripcion: 'Cálculo de las cuotas y de la liquidación de un crédito antes de solicitarlo.' },
          { id: 'cre-eventos', nombre: 'Eventos y seguimiento', icono: 'ti-calendar-event', descripcion: 'Gestiones, llamadas y compromisos de los asociados con su fecha de seguimiento.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Créditos', icono: 'ti-report-money', pantallas: [
          { id: 'cre-asociados', nombre: 'Asociados', icono: 'ti-users', destacado: true, descripcion: 'Ficha completa del asociado: datos, trabajo, referencias, patrimonio, beneficiarios, documentos y cuentas.', separador: true },
          { id: 'cre-solicitudes', nombre: 'Solicitudes de crédito', icono: 'ti-file-dollar', destacado: true, descripcion: 'Solicitud con sus cuotas, garantías y liquidación; se finaliza y se autoriza para crear el crédito.', separador: true },
          { id: 'cre-creditos', nombre: 'Administrar créditos', icono: 'ti-report-money', destacado: true, descripcion: 'Cuotas, pagos, abonos a capital, mora, exoneraciones, cambios de fecha, desembolsos y contabilización de cada crédito.', separador: true },
          { id: 'cre-recibos-pago', nombre: 'Recibos de pago', icono: 'ti-receipt-2', destacado: true, descripcion: 'Pago de cuotas, abonos a capital y otros pagos: se ubica en la cuota, sugiere lo pendiente y muestra los recibos de cada cuota.' }
        ] },
        { subgrupo: 'Cartera', icono: 'ti-wallet', pantallas: [
          { id: 'cre-asignar-cartera', nombre: 'Asignar cartera', icono: 'ti-wallet', descripcion: 'Pasa uno o varios créditos a una cartera de cobro.' },
          { id: 'cre-cartera', nombre: 'Administrar cartera', icono: 'ti-users-group', descripcion: 'Créditos según sus días de atraso, con la gestión de cobro.' }
        ] }
      ],
      ahorros: [
        { subgrupo: 'Cuentas', icono: 'ti-pig-money', pantallas: [
          { id: 'aho-cuentas', nombre: 'Cuentas de asociados', icono: 'ti-pig-money', destacado: true, descripcion: 'Aportaciones, retiros, saldo y certificados de cada cuenta de ahorro.' },
          { id: 'aho-certificados', nombre: 'Certificados', icono: 'ti-certificate', descripcion: 'Ahorro a plazo: autorización, intereses, retiro anticipado y vencimiento.' }
        ] },
        { subgrupo: 'Pagos', icono: 'ti-cash', pantallas: [
          { id: 'aho-intereses', nombre: 'Pago de intereses', icono: 'ti-cash-banknote', descripcion: 'Intereses vencidos de los certificados que se pagan a los asociados.' },
          { id: 'cre-recibos-ingreso', nombre: 'Recibos de ingresos', icono: 'ti-receipt', descripcion: 'Recibos de cuotas, aportaciones y otros ingresos por forma de pago.' },
          { id: 'cre-recibos-egreso', nombre: 'Recibos de egresos', icono: 'ti-receipt-refund', descripcion: 'Recibos de retiros, intereses y otros egresos.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Procesos', icono: 'ti-settings-automation', pantallas: [
          { id: 'cre-reversar-pago', nombre: 'Reversar pago', icono: 'ti-arrow-back-up-double', destacado: true, descripcion: 'Reversa el último pago activo de un crédito y devuelve sus cuotas y saldos a como estaban antes del recibo.', separador: true },
          { id: 'cre-congelar', nombre: 'Congelar crédito', icono: 'ti-snowflake', descripcion: 'Congela un crédito atrasado: calcula su mora a la fecha y lo pasa a jurídico. También lo descongela.', separador: true },
          { id: 'cre-renegociar', nombre: 'Renegociar crédito', icono: 'ti-refresh', descripcion: 'Cancela uno o varios créditos del asociado y abre uno nuevo con otras condiciones.', separador: true },
          { id: 'cre-abonos-capital', nombre: 'Movimiento de abonos a capital', icono: 'ti-arrow-down-circle', descripcion: 'Abonos a capital con el capital anterior y el actual, y registro de abonos nuevos.', separador: true },
          { id: 'cre-mora', nombre: 'Cálculo de mora', icono: 'ti-percentage', descripcion: 'Calcula la mora y los gastos administrativos de los créditos atrasados.', separador: true },
          { id: 'cre-contabilizar', nombre: 'Contabilización', icono: 'ti-book-upload', descripcion: 'Genera las partidas de los créditos, desembolsos y recibos.', separador: true },
          { id: 'cre-flujo', nombre: 'Flujo de efectivo', icono: 'ti-chart-histogram', descripcion: 'Entradas y salidas proyectadas por mes.' }
        ] }
      ],
      consultas: [
        { subgrupo: 'Consultas', icono: 'ti-file-search', pantallas: [
          { id: 'cre-estado-asociado', nombre: 'Estado de cuenta del asociado', icono: 'ti-user-dollar', destacado: true, descripcion: 'Créditos, ahorros, certificados y recibos de un asociado.' },
          { id: 'cre-vencimientos', nombre: 'Vencimientos', icono: 'ti-calendar-due', descripcion: 'Cuotas, intereses y certificados que vencen entre dos fechas.' },
          { id: 'cre-consulta-recibos', nombre: 'Consulta de recibos', icono: 'ti-file-search', descripcion: 'Todos los recibos por fecha, tipo, estado y forma de pago.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Créditos', icono: 'ti-report-money', pantallas: [
          { id: 'cre-reportes', nombre: 'Reportes de créditos', icono: 'ti-report-money', descripcion: 'Carteras, saldos, concesión, recuperación, ingresos, cancelaciones, jurídico e histórico.' }
        ] },
        { subgrupo: 'Ahorros', icono: 'ti-pig-money', pantallas: [
          { id: 'aho-reportes', nombre: 'Reportes de ahorros', icono: 'ti-report-analytics', descripcion: 'Plazos fijos, intereses pagados y pendientes, cuentas y movimientos.' }
        ] }
      ],
      propiedades: [
        { subgrupo: 'Registros', icono: 'ti-edit', pantallas: [
          { id: 'prop-asociados', nombre: 'Asociados propietarios', icono: 'ti-user-shield', descripcion: 'Propiedades, contratos y facturación de cada asociado propietario.' },
          { id: 'prop-inquilinos', nombre: 'Inquilinos', icono: 'ti-users', descripcion: 'Datos del inquilino con sus contratos, facturación, recibos y saldo.' },
          { id: 'prop-propiedades', nombre: 'Propiedades', icono: 'ti-building-estate', destacado: true, descripcion: 'Dirección, propietario, datos registrales, estado e inquilino actual.' },
          { id: 'prop-contratos', nombre: 'Contratos de arrendamiento', icono: 'ti-file-text', destacado: true, descripcion: 'Renta, vigencia, depósito en garantía, renovación, cobros y contabilización.' }
        ] },
        { subgrupo: 'Operaciones', icono: 'ti-briefcase', pantallas: [
          { id: 'prop-facturacion', nombre: 'Facturación', icono: 'ti-file-invoice', destacado: true, descripcion: 'Rentas, mantenimiento, servicios, mora y depósitos facturados, con su saldo.' },
          { id: 'prop-cobros', nombre: 'Cobros y recibos', icono: 'ti-receipt', descripcion: 'Recibos de los inquilinos y devoluciones de depósito en garantía.' }
        ] },
        { subgrupo: 'Procesos', icono: 'ti-settings-automation', pantallas: [
          { id: 'prop-facturar-mes', nombre: 'Facturar rentas del mes', icono: 'ti-calendar-dollar', descripcion: 'Factura de una vez las rentas de todos los contratos vigentes.' },
          { id: 'prop-mora', nombre: 'Mora de rentas', icono: 'ti-percentage', descripcion: 'Carga la mora de los documentos vencidos según cada contrato.' }
        ] },
        { subgrupo: 'Reportes', icono: 'ti-chart-bar', pantallas: [
          { id: 'prop-reportes', nombre: 'Reportes de propiedades', icono: 'ti-report-analytics', descripcion: 'Ocupación, contratos por vencer, rentas, cobros, antigüedad de saldos y rendimiento.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'comercio',
    corto: 'Import. y export.',
    color: 'turquesa',
    nombre: 'Importaciones y exportaciones',
    icono: 'ti-world',
    descripcion: 'Pólizas, DUCA, costos de importación y embarques.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Aduanas', icono: 'ti-building-community', pantallas: [
          { id: 'com-agentes', nombre: 'Agentes aduanales', icono: 'ti-id', descripcion: 'Agentes aduanales con su licencia, contacto y honorario.' },
          { id: 'com-aduanas', nombre: 'Aduanas', icono: 'ti-building-community', descripcion: 'Aduanas marítimas, terrestres, aérea, express e internas de Guatemala.' },
          { id: 'com-tipos-documento', nombre: 'Tipos de documento', icono: 'ti-files', descripcion: 'Tipos de documento de importación y exportación: lista de valores de los documentos adjuntos.' },
          { id: 'com-incoterms', nombre: 'Incoterms', icono: 'ti-world-share', descripcion: 'Incoterms 2020 con quién paga el flete y el seguro.' },
          { id: 'com-parametros', nombre: 'Parámetros generales', icono: 'ti-adjustments', descripcion: 'Parámetros de importación y exportación por empresa: gastos operativos, rentabilidad, descuento máximo, IVA, tipo de cambio y aduana.' }
        ] },
        { subgrupo: 'Aranceles y transporte', icono: 'ti-barcode', pantallas: [
          { id: 'com-partidas', nombre: 'Partidas arancelarias', icono: 'ti-barcode', descripcion: 'Partidas del SAC con su DAI e IVA.' },
          { id: 'com-transportistas', nombre: 'Navieras y transportistas', icono: 'ti-ship', descripcion: 'Navieras, aerolíneas, transportistas terrestres y couriers.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Comercio exterior', icono: 'ti-world', pantallas: [
          { subgrupo: 'Importaciones', icono: 'ti-file-import', pantallas: [
            { id: 'com-polizas', nombre: 'Pólizas de importación', icono: 'ti-file-import', descripcion: 'DUCA con productos, FOB, flete, seguro, partidas y gastos locales; PDF de la DUCA, etapas aduaneras y liquidación.' },
            { id: 'com-recibos', nombre: 'Recibos de gastos', icono: 'ti-receipt-2', descripcion: 'Pagos a proveedores de una póliza que aún no envían su factura: detalle de gastos, comprobante de pago y liquidación con la factura (actualiza el costo y el kardex).' }
          ] },
          { subgrupo: 'Exportaciones', icono: 'ti-file-export', pantallas: [
            { id: 'com-exportaciones', nombre: 'Exportaciones', icono: 'ti-file-export', descripcion: 'Exportaciones con cliente, destino, Incoterm, productos y valor en quetzales.' }
          ] },
          { id: 'com-embarques', nombre: 'Embarques', icono: 'ti-ship', descripcion: 'Seguimiento de embarques con estado, ETA y bitácora de eventos.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Importaciones', icono: 'ti-file-import', pantallas: [
          { id: 'com-liquidacion', nombre: 'Costeo', icono: 'ti-calculator', descripcion: 'Costeo de las pólizas: CIF, DAI, IVA y gastos prorrateados por valor, peso o cantidad; costo unitario de cada producto.' },
          { id: 'com-imp-inventario', nombre: 'Integración con inventarios', icono: 'ti-building-warehouse', descripcion: 'Ingreso a bodega de las pólizas liquidadas al costo liquidado, con vínculo de productos y su kardex.' },
          { id: 'com-imp-rentabilidad', nombre: 'Rentabilidad', icono: 'ti-chart-arrows-vertical', descripcion: 'Ventas netas de cada producto importado contra su costo de importación: utilidad, margen y recargo.' },
          { id: 'com-imp-contable', nombre: 'Integración contable', icono: 'ti-file-invoice', descripcion: 'Partida de cada póliza: inventario e IVA crédito contra proveedor del exterior, tributos de aduana y acreedores.' }
        ] },
        { subgrupo: 'Exportaciones', icono: 'ti-file-export', pantallas: [
          { id: 'com-exp-costeo', nombre: 'Costeo', icono: 'ti-calculator', descripcion: 'Costo de la mercadería, gastos de exportación y fletes a cargo; utilidad y margen de cada exportación.' },
          { id: 'com-exp-inventario', nombre: 'Integración con inventarios', icono: 'ti-building-warehouse', descripcion: 'Salida de bodega de la mercadería exportada al costo, con existencia y kardex.' },
          { id: 'com-exp-rentabilidad', nombre: 'Rentabilidad', icono: 'ti-chart-arrows-vertical', descripcion: 'Utilidad y margen por exportación, país, cliente o producto.' },
          { id: 'com-exp-contable', nombre: 'Integración contable', icono: 'ti-file-invoice', descripcion: 'Partida de cada exportación: clientes del exterior, ventas, costo de ventas, inventario y gastos.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report', pantallas: [
          { id: 'com-importaciones-periodo', nombre: 'Importaciones por período', icono: 'ti-calendar-stats', descripcion: 'Pólizas liquidadas por mes con CIF, DAI, IVA, gastos y costo. PDF y Excel.' },
          { id: 'com-costo-poliza', nombre: 'Costo por póliza', icono: 'ti-receipt', descripcion: 'Costo de cada producto por póliza: FOB, flete y seguro, DAI, gastos, unitario y recargo. PDF y Excel.' },
          { id: 'com-exportaciones-destino', nombre: 'Exportaciones por destino', icono: 'ti-world', descripcion: 'Exportaciones por país con su participación. PDF y Excel.' },
          { id: 'com-tributos-aduana', nombre: 'Tributos de aduana', icono: 'ti-receipt-tax', descripcion: 'DAI e IVA de importación por mes y aduana (crédito fiscal). PDF y Excel.' },
          { id: 'com-recibos-pendientes', nombre: 'Recibos pendientes de factura', icono: 'ti-receipt-2', descripcion: 'Recibos de gastos pagados sin factura, por póliza y DUCA: fecha de emisión, proveedor, NIT, detalle, pago, valor y días pendientes. PDF y Excel.' }
        ] }
      ],
      mantenimientos: [
        { subgrupo: 'Importaciones', icono: 'ti-file-import', pantallas: [
          { id: 'com-bitacora-reversiones', nombre: 'Bitácora de reversiones', icono: 'ti-history', descripcion: 'Reversiones y eliminaciones de pólizas: DUCA, partes quitadas, usuario, fecha y hora y motivo, con la imagen de cómo estaba la póliza y la opción de restaurarla con sus cálculos y documentos.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'hospital',
    corto: 'Hospital',
    color: 'rojo',
    hereda: 'comercio',
    nombre: 'Administración hospitalaria',
    icono: 'ti-building-hospital',
    descripcion: 'Pacientes, admisión, cuenta del paciente, camas, honorarios médicos, aseguradoras y facturación hospitalaria.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Pacientes y médicos', icono: 'ti-user-heart', pantallas: [
          { id: 'hos-pacientes', nombre: 'Pacientes', icono: 'ti-user-heart', descripcion: 'Expediente del paciente: datos personales, alergias, contacto de emergencia y aseguradora.' },
          { id: 'hos-medicos', nombre: 'Médicos y especialidades', icono: 'ti-stethoscope', descripcion: 'Médicos con colegiado, especialidad, tipo, participación del hospital y retención de ISR.' }
        ] },
        { subgrupo: 'Instalaciones y tarifas', icono: 'ti-building-hospital', pantallas: [
          { id: 'hos-tipos-habitacion', nombre: 'Tipos de habitación', icono: 'ti-door', descripcion: 'Privada, semiprivada, múltiple, suite y cuidados especiales, con su nivel de cuidado y lo que incluyen.' },
          { id: 'hos-camas', nombre: 'Áreas, habitaciones y camas', icono: 'ti-bed', descripcion: 'Áreas y camas con su tarifa diaria y estado.' },
          { id: 'hos-servicios', nombre: 'Servicios y tarifas', icono: 'ti-list-check', descripcion: 'Procedimientos, laboratorio, imagenología, honorarios, quirófano e insumos con su precio.' },
          { id: 'hos-aseguradoras', nombre: 'Aseguradoras y convenios', icono: 'ti-shield-heart', descripcion: 'Aseguradoras con deducible, coaseguro y días de crédito.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'hos-tipos-actividades', nombre: 'Tipos de actividades del hospital', icono: 'ti-category', descripcion: 'Pacientes, quirófano, limpieza, farmacia y administración: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Atención', icono: 'ti-heartbeat', pantallas: [
          { id: 'hos-admision', nombre: 'Ingreso de pacientes', icono: 'ti-door-enter', descripcion: 'Ingreso por emergencia (con triaje) o ingreso normal, con cama, responsable, registros asociados y documentos.' },
          { id: 'hos-encamamiento', nombre: 'Encamamiento', icono: 'ti-bed', descripcion: 'Habitación, cama, estado, antecedentes, plan de cuidado y acompañante del paciente que se queda internado.' },
          { id: 'hos-documentos', nombre: 'Documentos de ingreso', icono: 'ti-files', descripcion: 'Consentimientos, declinación, confidencialidad, contrato, pagaré, garantía de pago, seguro e inventario para imprimir y firmar.' },
          { id: 'hos-citas', nombre: 'Citas y agenda médica', icono: 'ti-calendar-plus', descripcion: 'Agenda diaria por médico con el estado de cada cita.' },
          { id: 'hos-cuenta', nombre: 'Cuenta del paciente', icono: 'ti-file-invoice', descripcion: 'Cargos (servicios, honorarios, días-cama, farmacia), anticipos y estado de cuenta.' },
          { id: 'hos-ordenes', nombre: 'Órdenes médicas y farmacia', icono: 'ti-pill', descripcion: 'Órdenes médicas y despacho de medicamentos e insumos desde la bodega a la cuenta.' },
          { id: 'hos-quirofanos', nombre: 'Programación de quirófanos', icono: 'ti-heart-rate-monitor', descripcion: 'Programación de cirugías por sala, cirujano y anestesiólogo.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Hospital', icono: 'ti-settings-automation', pantallas: [
          { id: 'hos-censo', nombre: 'Censo diario y día-cama', icono: 'ti-bed', descripcion: 'Mapa de camas, censo del día y carga automática del día-cama.' },
          { id: 'hos-egreso', nombre: 'Egreso y facturación', icono: 'ti-door-exit', descripcion: 'Egreso con distribución entre aseguradora y paciente, reclamo automático y registro de facturas.' },
          { id: 'hos-honorarios', nombre: 'Liquidación de honorarios', icono: 'ti-cash', descripcion: 'Honorarios médicos del período menos la participación del hospital y la retención de ISR.' },
          { id: 'hos-reclamos', nombre: 'Reclamos a aseguradoras', icono: 'ti-file-certificate', descripcion: 'Seguimiento de reclamos: revisión, aprobación, pago o rechazo.' },
          { id: 'hos-caja', nombre: 'Cierre de caja hospitalaria', icono: 'ti-cash-register', descripcion: 'Pagos del día por forma de pago y arqueo del efectivo.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report-medical', pantallas: [
          { id: 'hos-rep-ocupacion', nombre: 'Censo y ocupación', icono: 'ti-chart-pie', descripcion: 'Ocupación por área con días-cama ocupados y disponibles. PDF y Excel.' },
          { id: 'hos-rep-ingresos', nombre: 'Ingresos por servicio y médico', icono: 'ti-chart-bar', descripcion: 'Ingresos del período por tipo de servicio y por médico. PDF y Excel.' },
          { id: 'hos-rep-cuentas', nombre: 'Cuentas abiertas de pacientes', icono: 'ti-file-invoice', descripcion: 'Admisiones abiertas y egresadas con su saldo. PDF y Excel.' },
          { id: 'hos-rep-cartera', nombre: 'Cartera de aseguradoras', icono: 'ti-shield-heart', descripcion: 'Reclamos pendientes por aseguradora y antigüedad. PDF y Excel.' },
          { id: 'hos-rep-indicadores', nombre: 'Indicadores hospitalarios', icono: 'ti-gauge', descripcion: 'Ocupación, estancia promedio, giro de cama, intervalo de sustitución, ingreso por egreso y mortalidad.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'clinicas',
    corto: 'Clínicas Médicas',
    color: 'verde',
    hereda: 'hospital',
    nombre: 'Clínicas médicas',
    icono: 'ti-stethoscope',
    descripcion: 'Consulta externa: agenda, recepción, consulta médica con CIE-10, recetas, órdenes, cobros, paquetes, honorarios, aseguradoras e integración contable.',
    subgrupos: {
      catalogos: [
        { subgrupo: 'Personal y pacientes', icono: 'ti-stethoscope', pantallas: [
          { id: 'cli-medicos', nombre: 'Médicos, especialidades y horarios', icono: 'ti-stethoscope', descripcion: 'Médicos (compartidos con Hospital) con su participación y retención, especialidades y horarios de atención por consultorio.' }
        ] },
        { subgrupo: 'Clínica', icono: 'ti-building-community', pantallas: [
          { id: 'cli-consultorios', nombre: 'Clínicas y consultorios', icono: 'ti-door', descripcion: 'Consultorios por sede con su especialidad y equipo.' },
          { id: 'cli-servicios', nombre: 'Servicios, tarifas y paquetes', icono: 'ti-list-check', descripcion: 'Servicios con precio particular, tarifas y copagos por aseguradora, aseguradoras y paquetes de sesiones.' }
        ] },
        { subgrupo: 'Clínico', icono: 'ti-vaccine', pantallas: [
          { id: 'cli-diagnosticos', nombre: 'Diagnósticos CIE-10', icono: 'ti-vaccine', descripcion: 'Catálogo CIE-10 con los diagnósticos más frecuentes de consulta externa.' },
          { id: 'cli-vademecum', nombre: 'Medicamentos y plantillas', icono: 'ti-pill', descripcion: 'Vademécum para recetas y plantillas de historia y examen físico por especialidad.' }
        ] },
        { subgrupo: 'Tareas y actividades', icono: 'ti-checklist', pantallas: [
          { id: 'cli-tipos-actividades', nombre: 'Tipos de actividades de clínicas', icono: 'ti-category', descripcion: 'Atención, apoyo clínico, limpieza y administración: qué comprende cada tipo y qué actividades lo usan.' }
        ] }
      ],
      registros: [
        { subgrupo: 'Atención', icono: 'ti-heartbeat', pantallas: [
          { id: 'cli-expediente', nombre: 'Pacientes y expediente clínico', icono: 'ti-user-heart', descripcion: 'Datos del paciente, antecedentes, alergias, historial de consultas e impresión de la historia clínica.' },
          { id: 'cli-agenda', nombre: 'Agenda de citas', icono: 'ti-calendar-event', descripcion: 'Citas por día y médico con los espacios libres según los horarios; confirmar, cancelar o marcar no asistió.' },
          { id: 'cli-recepcion', nombre: 'Recepción y signos vitales', icono: 'ti-heartbeat', descripcion: 'Llegada del paciente, sala de espera con su tiempo, signos vitales e IMC y paso a consulta.' },
          { id: 'cli-consulta', nombre: 'Consulta médica', icono: 'ti-clipboard-heart', descripcion: 'Consulta SOAP con plantillas, diagnósticos CIE-10, receta, órdenes, impresión y traslado a hospitalización.' },
          { id: 'cli-ordenes', nombre: 'Órdenes y resultados', icono: 'ti-microscope', descripcion: 'Órdenes de laboratorio, imagen y procedimientos con su estado y resultado.' },
          { id: 'cli-documentos', nombre: 'Constancias y referencias', icono: 'ti-certificate', descripcion: 'Certificados médicos, incapacidades, constancias de asistencia y referencias impresas.' }
        ] },
        { subgrupo: 'Caja', icono: 'ti-cash-register', pantallas: [
          { id: 'cli-cobro', nombre: 'Cobro de consulta', icono: 'ti-cash-register', descripcion: 'Cobro particular, con aseguradora (copago o coaseguro) o con sesión de paquete; insumos con salida de inventario y recibo.' }
        ] }
      ],
      procesos: [
        { subgrupo: 'Clínica', icono: 'ti-settings-automation', pantallas: [
          { id: 'cli-confirmacion', nombre: 'Confirmación de citas y lista de espera', icono: 'ti-phone-check', descripcion: 'Confirmación de las citas del día siguiente, lista de espera y citas pasadas como no asistió.' },
          { id: 'cli-paquetes', nombre: 'Paquetes y membresías', icono: 'ti-ticket', descripcion: 'Venta de paquetes con su ingreso diferido, sesiones usadas, saldo y vencimiento.' },
          { id: 'cli-caja', nombre: 'Cierre de caja diario', icono: 'ti-cash-banknote', descripcion: 'Cierre de cada cajero por forma de pago con el efectivo contado y su diferencia.' },
          { id: 'cli-honorarios', nombre: 'Liquidación de honorarios', icono: 'ti-receipt-tax', descripcion: 'Honorarios por médico menos la participación de la clínica y la retención de ISR; pago.' },
          { id: 'cli-reclamos', nombre: 'Reclamos a aseguradoras', icono: 'ti-shield-heart', descripcion: 'Lotes de cobros por aseguradora con lo aprobado, glosas y pagos.' }
        ] },
        { subgrupo: 'Integración contable', icono: 'ti-arrows-join', pantallas: [
          { id: 'cli-contabilidad', nombre: 'Integración contable', icono: 'ti-arrows-join', descripcion: 'Partida de ingresos del día (caja, bancos, aseguradoras, ingresos, diferido e IVA) y auxiliares contra contabilidad.' }
        ] }
      ],
      reportes: [
        { subgrupo: 'Reportes', icono: 'ti-report-analytics', pantallas: [
          { id: 'cli-rep-productividad', nombre: 'Agenda y productividad por médico', icono: 'ti-user-check', descripcion: 'Citas, atendidas, ausentismo, espera, duración e ingresos por médico. PDF y Excel.' },
          { id: 'cli-rep-morbilidad', nombre: 'Morbilidad CIE-10', icono: 'ti-virus', descripcion: 'Diagnósticos más frecuentes con casos nuevos, sexo y grupos de edad. PDF y Excel.' },
          { id: 'cli-rep-ingresos', nombre: 'Ingresos por servicio, médico y forma de pago', icono: 'ti-report-money', descripcion: 'Ingresos de pacientes, aseguradoras y paquetes agrupados a elección. PDF y Excel.' },
          { id: 'cli-rep-ocupacion', nombre: 'Ocupación de consultorios', icono: 'ti-door', descripcion: 'Horas disponibles según horarios contra horas citadas por consultorio. PDF y Excel.' },
          { id: 'cli-rep-cartera', nombre: 'Cartera de aseguradoras y honorarios', icono: 'ti-shield-heart', descripcion: 'Saldos por aseguradora por antigüedad y honorarios liquidados por pagar. PDF y Excel.' },
          { id: 'cli-rep-indicadores', nombre: 'Indicadores de la clínica', icono: 'ti-gauge', descripcion: 'Pacientes nuevos y recurrentes, consultas por día, ticket promedio, ausentismo y espera. PDF y Excel.' }
        ] }
      ]
    },
    opciones: {
      ayuda: ['Manual del módulo', 'Preguntas frecuentes']
    }
  },
  {
    id: 'canalizacion',
    corto: 'Canalización Clientes',
    color: 'turquesa',
    hereda: 'facturacion',
    nombre: 'Canalización Clientes',
    icono: 'ti-filter-dollar',
    sistema: 'Canalización Clientes',
    enlace: 'canalizacion.html',
    descripcion: 'Prospectos y negociaciones por etapas, contactos, cotizaciones, cobros, automatización, contact center, marketing e inteligencia de ventas.',
    subgrupos: {},
    opciones: {}
  },
  {
    id: 'odontologia',
    corto: 'Odontología',
    color: 'azul',
    hereda: 'hospital',
    nombre: 'Odontología',
    icono: 'ti-dental',
    sistema: 'Plus Dental',
    enlace: 'https://consisav.github.io/PlusDental/',
    descripcion: 'Clínica dental: abre el sistema Plus Dental (pacientes, citas, odontograma, tratamientos y cobros).',
    subgrupos: {},
    opciones: {}
  }
];

// Inventarios › Catálogos: acceso a los grupos de Compras (Generales y Proveedores) y al grupo Productos de
// Facturación/Ventas. Son los mismos objetos, así que cualquier cambio en esos grupos se ve también aquí.
(function () {
  const mod = (id) => window.MODULOS.find((m) => m.id === id);
  const inv = mod('inventarios'), com = mod('compras'), fac = mod('facturacion');
  if (!inv || !com || !fac) return;
  inv.subgrupos.catalogos = [
    ...(com.subgrupos.catalogos || []).filter((s) => s.subgrupo !== 'Condiciones de compra'),
    ...(fac.subgrupos.catalogos || []).filter((s) => s.subgrupo === 'Productos')
  ];
})();

// Reportes de Facturación/Ventas y de Compras (reportes_comerciales.js).
(function () {
  const mod = (id) => window.MODULOS.find((m) => m.id === id);
  const pon = (id, subgrupo, pantallas) => { const m = mod(id); if (!m) return; m.subgrupos = m.subgrupos || {}; m.subgrupos.reportes = [{ subgrupo, icono: 'ti-report-analytics', pantallas }]; };
  pon('facturacion', 'Reportes de ventas', [
    { id: 'ventas-por-periodo', nombre: 'Ventas por período', icono: 'ti-calendar-stats', descripcion: 'Ventas del período por mes (resumido) o por factura (detallado), de un producto o de todos, con gráfica. PDF y Excel.' },
    { id: 'ventas-por-cliente', nombre: 'Ventas por cliente', icono: 'ti-users', descripcion: 'Ventas del período por cliente con su participación, de un producto o de todos; detallado con sus facturas. PDF y Excel.' },
    { id: 'reporte-cuentas-por-cobrar', nombre: 'Cuentas por cobrar', icono: 'ti-cash', descripcion: 'Saldo por cobrar a una fecha con antigüedad (no vencido, 1-30, 31-60, 61-90 y más de 90 días), por cliente o por factura. PDF y Excel.' },
    { id: 'grafica-de-ventas', nombre: 'Gráfica de ventas', icono: 'ti-chart-histogram', separador: true, descripcion: 'Ventas por mes, clientes principales y productos principales del período, con su tabla de datos. PDF y Excel.' },
    { id: 'reportes-gerenciales', nombre: 'Reportes Gerenciales', icono: 'ti-report-analytics', descripcion: 'Reportes del módulo por organización, localidad y usuario con sus salidas (PDF, Excel, voz, WhatsApp y correo), generados manual o automáticamente con su frecuencia.' }
  ]);
  pon('compras', 'Reportes de compras', [
    { id: 'compras-por-periodo', nombre: 'Compras por período', icono: 'ti-calendar-stats', descripcion: 'Compras del período por mes (resumido) o por documento (detallado), de un producto o de todos, con gráfica. PDF y Excel.' },
    { id: 'compras-por-proveedor', nombre: 'Compras por proveedor', icono: 'ti-truck', descripcion: 'Compras del período por proveedor con su participación, de un producto o de todos; detallado con sus documentos. PDF y Excel.' },
    { id: 'reporte-cuentas-por-pagar', nombre: 'Cuentas por pagar', icono: 'ti-receipt-2', descripcion: 'Saldo por pagar a una fecha con antigüedad (no vencido, 1-30, 31-60, 61-90 y más de 90 días), por proveedor o por documento. PDF y Excel.' },
    { id: 'grafica-de-compras', nombre: 'Gráfica de compras', icono: 'ti-chart-histogram', descripcion: 'Compras por mes, proveedores principales y productos principales del período, con su tabla de datos. PDF y Excel.' },
    { id: 'reportes-gerenciales', nombre: 'Reportes Gerenciales', icono: 'ti-report-analytics', separador: true, descripcion: 'Reportes de compras, cuentas por pagar, inventario, bancos y Análisis de Compras por organización, localidad y usuario con sus salidas (PDF, Excel, voz, WhatsApp y correo), generados manual o automáticamente con su frecuencia.' }
  ]);
})();

// Contabilidad › Reportes y gráficas (contabilidad_reportes.js).
(function () {
  const m = window.MODULOS.find((x) => x.id === 'contabilidad');
  if (!m) return;
  m.subgrupos = m.subgrupos || {};
  m.subgrupos.reportes = [
    { subgrupo: 'Libros contables', icono: 'ti-books', pantallas: [
      { id: 'libro-diario', nombre: 'Libro diario', icono: 'ti-notebook', descripcion: 'Partidas del período en orden cronológico con su detalle de cuentas (detallado) o una línea por partida (resumido); por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'libro-mayor', nombre: 'Libro mayor', icono: 'ti-book-2', descripcion: 'Movimientos de cada cuenta con saldo inicial, debe, haber y saldo acumulado; una cuenta o todas; detallado o resumido; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'balanza-de-comprobacion', nombre: 'Balanza de comprobación', icono: 'ti-scale', descripcion: 'Saldos iniciales, movimientos y saldos finales deudores y acreedores por cuenta y nivel, con la comprobación de cuadre; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'libro-inventarios-balances', nombre: 'Libro de inventarios y balances', icono: 'ti-book', descripcion: 'Inventario de las cuentas de balance al cierre y resumen de resultados del ejercicio, con el folio del libro autorizado; por organización, empresa o sucursal. PDF y Excel.' }
    ] },
    { subgrupo: 'Estados financieros', icono: 'ti-report-money', pantallas: [
      { id: 'balance-general', nombre: 'Balance general', icono: 'ti-building-bank', descripcion: 'Activo, pasivo y patrimonio a una fecha por nivel de cuenta, con el resultado del ejercicio, cuadre, gráficas y firmas; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'estado-de-resultados', nombre: 'Estado de resultados', icono: 'ti-chart-line', descripcion: 'Ingresos, costos y gastos del período con utilidad bruta, de operación y neta, % sobre ingresos y columnas por mes; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'estado-cambios-patrimonio', nombre: 'Estado de cambios en el patrimonio', icono: 'ti-building-bank', descripcion: 'Saldo inicial, resultado, cierre, reserva legal, traslados y otros movimientos de cada cuenta del patrimonio; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'estados-comparativos', nombre: 'Estados financieros comparativos', icono: 'ti-arrows-diff', descripcion: 'Balance general o estado de resultados con una columna por año, de uno hasta diez años, con variación absoluta y porcentual; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'con-consolidacion', nombre: 'Consolidación de empresas', icono: 'ti-buildings', destacado: true, descripcion: 'Balance general y estado de resultados de la organización con una columna por empresa o por sucursal, eliminaciones entre compañías y total consolidado.' },
      { id: 'resultados-centro-costo', nombre: 'Resultados por centro de costo', icono: 'ti-hierarchy-2', descripcion: 'Estado de resultados con una columna por centro de costo principal y su gráfica; por organización, empresa o sucursal. PDF y Excel.' },
      { id: 'presupuesto-vs-ejecutado', nombre: 'Presupuesto vs. ejecutado', icono: 'ti-target-arrow', descripcion: 'Rubros del presupuesto del año con lo presupuestado, ejecutado, variación y % de ejecución por grupo; por organización, empresa o sucursal. PDF y Excel.' }
    ] },
    { subgrupo: 'Cierre y análisis', icono: 'ti-report-search', pantallas: [
      { id: 'rep-integraciones', nombre: 'Integraciones contables', icono: 'ti-arrows-join', descripcion: 'Saldos contables contra auxiliares, resumido o detallado por cuenta, con diferencias y gráfica. PDF y Excel.' },
      { id: 'bitacora-cierres', nombre: 'Bitácora de cierres', icono: 'ti-history', descripcion: 'Cierres y reaperturas de meses y ejercicios con usuario, fecha y motivo, y las partidas de los procesos automáticos. PDF y Excel.' },
      { id: 'sintesis-cierres', nombre: 'Síntesis por cuenta', icono: 'ti-report-search', descripcion: 'Cierres del sistema anterior por año, mes y tipo (maestro) y sus saldos por cuenta, con la cuenta mayor y sus subcuentas indentadas por nivel (detalle). PDF y Excel.' },
      { id: 'sintesis-centros', nombre: 'Síntesis por centro de costo', icono: 'ti-sitemap', descripcion: 'Cierres por centros de costo del sistema anterior (maestro) y sus saldos por centro, con el centro mayor y sus subcentros indentados por nivel (detalle). PDF y Excel.' }
    ] }
  ];
})();

// Contabilidad › Integración Corporativa (corporativo_*.js, scripts 707 y 709).
(function () {
  const m = window.MODULOS.find((x) => x.id === 'contabilidad');
  if (!m) return;
  const p = (id, nombre, icono, descripcion, mas) => ({ id, nombre, icono, descripcion, ...mas }), g = m.grupos || window.GRUPOS, q = 'Por toda la corporación, por una o varias empresas o por sucursal.';
  m.grupos = [...g.filter((x) => x.id !== 'ayuda'), { id: 'corporativa', nombre: 'Integración Corporativa', icono: 'ti-buildings' }, ...g.filter((x) => x.id === 'ayuda')];
  m.subgrupos.corporativa = [
    { subgrupo: 'Análisis corporativo', icono: 'ti-chart-infographic', pantallas: [
      p('ic-tablero', 'Tablero corporativo', 'ti-layout-dashboard', `Activo, patrimonio, ingresos y resultado del grupo, con gráficas, hallazgos, resumen por organización y detalle por empresa. ${q}`, { destacado: true }),
      p('ic-indicadores', 'Indicadores financieros', 'ti-gauge', `Liquidez, endeudamiento, márgenes y rentabilidad del grupo y de cada empresa contra su referencia. ${q}`)
    ] },
    { subgrupo: 'Estados financieros', icono: 'ti-report-money', pantallas: [
      p('ic-balance', 'Balance general', 'ti-building-bank', `Balance integrado, por organización o por empresa, con eliminaciones entre compañías, gráficas, PDF y Excel. ${q}`),
      p('ic-resultados', 'Estado de resultados', 'ti-chart-line', `Resultados integrados del período o mes por mes, por organización o por empresa. Gráficas, PDF y Excel. ${q}`),
      p('ic-patrimonio', 'Cambios en el patrimonio', 'ti-pig-money', `Saldo inicial, resultado, cierre, aportes y saldo final del patrimonio del grupo. Gráficas, PDF y Excel. ${q}`),
      p('ic-flujo', 'Flujo de efectivo', 'ti-arrows-exchange-2', `Operación, inversión y financiamiento por el método indirecto (NIC 7). Gráficas, PDF y Excel. ${q}`),
      p('ic-comparativos', 'Estados comparativos', 'ti-arrows-diff', `Balance o resultados del grupo de dos a cinco años, con su variación. Gráficas, PDF y Excel. ${q}`),
      p('ic-centros', 'Resultados por centro de costo', 'ti-hierarchy-2', `Estado de resultados del grupo con una columna por centro de costo. Gráficas, PDF y Excel. ${q}`),
      p('ic-presupuesto', 'Presupuesto vs. ejecutado', 'ti-target-arrow', `Presupuesto del año contra lo ejecutado, por rubro y por empresa. Gráficas, PDF y Excel. ${q}`)
    ] },
    { subgrupo: 'Libros contables', icono: 'ti-books', pantallas: [
      p('ic-diario', 'Libro diario', 'ti-notebook', `Partidas de las empresas en orden cronológico, resumido o detallado. Gráficas, PDF y Excel. ${q}`),
      p('ic-mayor-general', 'Diario mayor general', 'ti-books', `Movimiento de cada mes centralizado por cuenta, con saldo anterior y saldo final. Gráficas, PDF y Excel. ${q}`),
      p('ic-mayor', 'Libro mayor', 'ti-book-2', `Saldo inicial, movimientos y saldo final de una cuenta o de todas, resumido o detallado. Gráficas, PDF y Excel. ${q}`),
      p('ic-balanza', 'Balanza de comprobación', 'ti-scale', `Saldos iniciales, movimientos y saldos finales deudores y acreedores. Gráficas, PDF y Excel. ${q}`),
      p('ic-inventarios', 'Inventarios y balances', 'ti-book', `Inventario de las cuentas de balance y resultados del ejercicio. Gráficas, PDF y Excel. ${q}`)
    ] },
    { subgrupo: 'Libros fiscales', icono: 'ti-receipt-tax', pantallas: [
      p('ic-compras', 'Libro de compras', 'ti-book-2', `Compras y servicios con su IVA crédito, por documento o resumidas por empresa y mes. Gráficas, PDF y Excel. ${q}`),
      p('ic-ventas', 'Libro de ventas', 'ti-book', `Ventas y servicios con su IVA débito, por documento o resumidas por empresa y mes. Gráficas, PDF y Excel. ${q}`)
    ] }
  ];
})();

// Hospital y Clínicas médicas · catálogos y registros clínicos (salud.js, script 161).
(function () {
  const mod = (id) => window.MODULOS.find((m) => m.id === id);
  const p = (id, nombre, icono, descripcion) => ({ id, nombre, icono, descripcion });
  const PROC = p('med-procedimientos', 'Procedimientos, paquetes y kits', 'ti-slice', 'Procedimientos CIE-9-MC, paquetes quirúrgicos de precio cerrado y kits de insumos por procedimiento.');
  const LAB = p('med-laboratorio', 'Pruebas de laboratorio e imagen', 'ti-microscope', 'Pruebas y perfiles con valores de referencia y críticos; estudios de imagen con preparación y plantilla.');
  const CONV = p('med-convenios', 'Planes, convenios y referentes', 'ti-file-certificate', 'Planes de aseguradoras, empresas con convenio y médicos referentes con su comisión.');
  const RLAB = p('med-resultados-lab', 'Resultados de laboratorio', 'ti-test-pipe', 'Órdenes con sus pruebas, resultados con alerta bajo, alto o crítico, validación e informe impreso.');
  const RIMG = p('med-informes-imagen', 'Informes de imagen', 'ti-radioactive', 'Estudios realizados con hallazgos y conclusión del radiólogo; informe impreso.');
  const CONS = p('med-consentimientos', 'Consentimientos informados', 'ti-signature', 'Consentimientos quirúrgicos, anestésicos, de transfusión u hospitalización para firma.');
  const COT = p('med-cotizaciones', 'Cotizaciones', 'ti-file-dollar', 'Presupuestos al paciente por paquete o procedimiento con vigencia y conversión.');
  const GAR = p('med-garantias', 'Cartas de garantía', 'ti-shield-check', 'Preautorizaciones de aseguradoras: solicitado, autorizado, número de autorización y vencimiento.');
  const h = mod('hospital');
  if (h) {
    h.subgrupos.catalogos = [...(h.subgrupos.catalogos || []),
      { subgrupo: 'Procedimientos y apoyo', icono: 'ti-slice', pantallas: [PROC, LAB, CONV] },
      { subgrupo: 'Recursos del hospital', icono: 'ti-building-hospital', pantallas: [p('hos-recursos', 'Formulario, dietas, salas y personal', 'ti-building-hospital', 'Formulario terapéutico y controlados, dietas, salas de operaciones y partos, personal de enfermería y apoyo.')] }];
    h.subgrupos.registros = [...(h.subgrupos.registros || []),
      { subgrupo: 'Atención clínica', icono: 'ti-heartbeat', pantallas: [p('hos-triaje', 'Emergencia y triaje', 'ti-ambulance', 'Clasificación por prioridad, tiempos de espera, atención, diagnóstico y destino del paciente de emergencia.'),
        p('hos-notas', 'Notas de evolución y enfermería', 'ti-notes', 'Notas por turno con signos vitales, ingesta y excreta, dieta e interconsultas.'), p('hos-kardex', 'Kardex de medicamentos', 'ti-pill', 'Dosis programadas y administradas por paciente con responsable; dosis vencidas resaltadas.')] },
      { subgrupo: 'Apoyo diagnóstico', icono: 'ti-microscope', pantallas: [RLAB, RIMG] },
      { subgrupo: 'Quirófano y obstetricia', icono: 'ti-slice', pantallas: [p('hos-hoja-quirurgica', 'Hoja quirúrgica', 'ti-slice', 'Equipo, anestesia, tiempos, lista de verificación de cirugía segura OMS, protocolo operatorio y conteo.'),
        p('hos-partos', 'Partos y recién nacidos', 'ti-baby-carriage', 'Partos y cesáreas con datos del recién nacido y APGAR; constancia de nacimiento para el RENAP.')] },
      { subgrupo: 'Documentos clínicos', icono: 'ti-file-text', pantallas: [CONS, p('hos-epicrisis', 'Epicrisis', 'ti-file-text', 'Resumen de egreso con diagnósticos, procedimientos, condición, tratamiento y recomendaciones.'),
        p('hos-defunciones', 'Defunciones', 'ti-cross', 'Fallecimientos con su cadena de causas CIE-10, mortalidad antes y después de 48 horas y certificado.')] },
      { subgrupo: 'Comercial', icono: 'ti-file-dollar', pantallas: [COT, GAR] }];
  }
  const c = mod('clinicas');
  if (c) {
    c.subgrupos.catalogos = [...(c.subgrupos.catalogos || []), { subgrupo: 'Procedimientos y apoyo', icono: 'ti-slice', pantallas: [PROC, LAB, CONV, p('cli-vacunas', 'Esquema de vacunación', 'ti-vaccine-bottle', 'Vacunas por edad con dosis, vía, producto y precio.')] }];
    c.subgrupos.registros = [...(c.subgrupos.registros || []),
      { subgrupo: 'Apoyo diagnóstico', icono: 'ti-microscope', pantallas: [RLAB, RIMG] },
      { subgrupo: 'Programas y documentos', icono: 'ti-heart-handshake', pantallas: [p('cli-controles', 'Control prenatal y niño sano', 'ti-heart-handshake', 'Controles del embarazo, del niño sano y de crónicos con alertas y próximo control.'),
        p('cli-vacunacion', 'Vacunación', 'ti-vaccine', 'Vacunas aplicadas con lote, responsable y próxima dosis.'), CONS, COT, GAR] }];
  }
})();

// Hospital y Clínicas médicas · procesos (salud_procesos.js, script 162).
(function () {
  const mod = (id) => window.MODULOS.find((m) => m.id === id);
  const p = (id, nombre, icono, descripcion) => ({ id, nombre, icono, descripcion });
  const FAC = p('med-facturacion', 'Facturación de cuentas', 'ti-file-invoice', 'Factura de la cuenta al paciente (contado) y a la aseguradora (crédito) en Facturación/Ventas, lista para certificar el DTE.');
  const GLO = p('med-glosas', 'Preautorizaciones y glosas', 'ti-file-alert', 'Preautorizaciones por atender y glosas de aseguradoras con su apelación y recuperación.');
  const INC = p('med-incobrables', 'Cuentas incobrables', 'ti-cash-off', 'Saldos vencidos de pacientes y aseguradoras: estimación y castigo con su partida contable.');
  const MAN = p('med-mantenimiento', 'Mantenimiento de equipo médico', 'ti-tool', 'Preventivo, correctivo, calibración y verificación del equipo médico con costo y próximo servicio.');
  const h = mod('hospital');
  if (h) {
    h.subgrupos.catalogos.find((x) => x.subgrupo === 'Recursos del hospital')?.pantallas.push(p('ceye-paquetes', 'Paquetes de esterilización', 'ti-box-seam', 'Paquetes que se esterilizan con su contenido, método y vigencia.'),
      p('hos-paquetes-sala', 'Paquetes de sala', 'ti-package', 'Paquetes de sala con su precio y contenido (servicios, productos y dispositivos) y su cargo a la cuenta del paciente.'), p('hos-dispositivos', 'Catálogo de dispositivos', 'ti-device-heart-monitor', 'Equipos y dispositivos médicos con área, costo, precio y estado.'));
    h.subgrupos.procesos = [...(h.subgrupos.procesos || []),
      { subgrupo: 'Cuenta del paciente', icono: 'ti-file-invoice', pantallas: [p('hos-kits-paquetes', 'Kits, paquetes y devoluciones', 'ti-package', 'Aplica paquetes quirúrgicos, carga kits con salida de inventario y registra devoluciones de farmacia.'),
        p('hos-auditoria-cuenta', 'Auditoría de cuenta médica', 'ti-file-search', 'Hallazgos de cada cuenta antes de facturar: sin precio, duplicados, sin orden, sin administración, garantía excedida, sin epicrisis.'), FAC] },
      { subgrupo: 'Aseguradoras y cartera', icono: 'ti-shield-heart', pantallas: [GLO, INC] },
      { subgrupo: 'Farmacia y servicios', icono: 'ti-pill', pantallas: [p('far-botiquines', 'Botiquines de piso', 'ti-first-aid-kit', 'Consumo por área y cantidad a reponer en cada botiquín de piso.'),
        p('far-controlados', 'Libro de medicamentos controlados', 'ti-lock-square', 'Entradas, salidas y existencia de controlados con paciente y médico; libro foliado.'),
        p('ceye-esterilizacion', 'Esterilización (CEYE)', 'ti-temperature', 'Ciclos del autoclave con indicadores, paquetes esterilizados con lote y vencimiento.'), MAN] }];
  }
  const c = mod('clinicas');
  if (c) c.subgrupos.procesos = [...(c.subgrupos.procesos || []), { subgrupo: 'Caja y cartera', icono: 'ti-file-invoice', pantallas: [FAC, GLO, INC, MAN] }];
})();

// Hospital y Clínicas médicas · reportería e integración (salud_reportes.js, script 163).
(function () {
  const mod = (id) => window.MODULOS.find((m) => m.id === id);
  const p = (id, nombre, icono, descripcion) => ({ id, nombre, icono, descripcion });
  const DEP = p('med-depositos', 'Depósito de cierres de caja', 'ti-building-bank', 'Depósito del efectivo y cheques de los cierres de caja en una cuenta bancaria de Caja y Bancos.');
  const APO = p('med-rep-apoyo', 'Laboratorio e imagen', 'ti-microscope', 'Volumen por área y prueba, críticos, tiempo de entrega y estudios de imagen por modalidad. PDF y Excel.');
  const REN = p('med-rep-rentabilidad', 'Rentabilidad por servicio', 'ti-chart-pie', 'Ingresos, costo directo (farmacia y honorarios) y contribución por línea de servicio. PDF y Excel.');
  const ASE = p('med-rep-aseguradoras', 'Facturación y cartera por aseguradora', 'ti-shield-heart', 'Reclamado, aprobado, pagado, glosas y saldo por antigüedad de cada aseguradora. PDF y Excel.');
  const RET = p('med-rep-retenciones', 'Retenciones de ISR a médicos', 'ti-receipt-tax', 'Honorarios liquidados y retención de ISR por médico y NIT para la SAT. PDF y Excel.');
  const TAB = p('med-tablero', 'Tablero gerencial', 'ti-gauge', 'Ocupación, estancia, giro de cama, ingreso por paciente-día, consultas, ausentismo, ingresos y cartera.');
  const h = mod('hospital');
  if (h) {
    h.subgrupos.procesos = [...(h.subgrupos.procesos || []), { subgrupo: 'Integración financiera', icono: 'ti-arrows-join', pantallas: [p('hos-contabilidad', 'Integración contable del hospital', 'ti-arrows-join', 'Partida diaria de ingresos, costo de farmacia, pagos, aseguradoras y honorarios por centro de costo.'), DEP] }];
    h.subgrupos.reportes = [...(h.subgrupos.reportes || []),
      { subgrupo: 'Reportes clínicos', icono: 'ti-report-medical', pantallas: [p('med-rep-egresos', 'Morbilidad de egresos y estancia', 'ti-report-medical', 'Egresos por diagnóstico con estancia, edad, sexo y fallecidos. PDF y Excel.'),
        p('med-rep-mortalidad', 'Mortalidad hospitalaria', 'ti-heart-broken', 'Tasa bruta y neta por mes y por causa básica. PDF y Excel.'), p('med-rep-obstetricia', 'Partos y cesáreas', 'ti-baby-carriage', 'Nacimientos, % de cesárea, bajo peso, prematuros y APGAR bajo por mes. PDF y Excel.'),
        p('med-rep-emergencia', 'Emergencia y triaje', 'ti-ambulance', 'Pacientes por prioridad, espera contra la meta y destino. PDF y Excel.')] },
      { subgrupo: 'Reportes quirúrgicos y de apoyo', icono: 'ti-slice', pantallas: [p('med-rep-cirugias', 'Cirugías y uso de salas', 'ti-slice', 'Cirugías por cirujano, procedimiento, sala o anestesia con tiempos, complicaciones y lista OMS. PDF y Excel.'), APO,
        p('med-rep-farmacia', 'Consumo de farmacia', 'ti-pill', 'Despachos a pacientes con venta, costo y margen por producto, paciente o mes. PDF y Excel.')] },
      { subgrupo: 'Reportes financieros', icono: 'ti-report-money', pantallas: [REN, ASE, RET, p('hos-rep-personal', 'Personal por área y turno', 'ti-users-group', 'Personal por área, cargo y turno con su enlace a Nóminas. PDF y Excel.')] },
      { subgrupo: 'Tablero', icono: 'ti-gauge', pantallas: [TAB] }];
  }
  const c = mod('clinicas');
  if (c) {
    c.subgrupos.procesos = [...(c.subgrupos.procesos || []), { subgrupo: 'Integración financiera', icono: 'ti-arrows-join', pantallas: [DEP] }];
    c.subgrupos.reportes = [...(c.subgrupos.reportes || []), { subgrupo: 'Reportes financieros y gerenciales', icono: 'ti-report-money', pantallas: [APO, REN, ASE, RET, TAB] }];
  }
})();

// Orden del menú principal de módulos y separadores (debajo de Presupuesto y Flujo, Importaciones y exportaciones,
// Almacenes y Logística, Administración de Cultivos y Lotificaciones).
(function () {
  const orden = ['administracion', 'contabilidad', 'caja-bancos', 'facturacion', 'compras', 'sat', 'activos-fijos', 'nominas', 'presupuesto-flujo', 'comercio', 'inventarios', 'almacenes', 'distribucion', 'cultivo', 'avicola', 'concentrados', 'creditos', 'lotificaciones', 'hospital', 'clinicas', 'odontologia'];
  const pos = (m) => { const i = orden.indexOf(m.id); return i < 0 ? 999 : i; };
  window.MODULOS.sort((a, b) => pos(a) - pos(b));
  window.MODULOS.forEach((m) => { m.separador = ['presupuesto-flujo', 'comercio', 'almacenes', 'cultivo', 'lotificaciones'].includes(m.id); });
})();

// Opciones sueltas del menú que ya tienen su pantalla: al tocarlas se abre esa pantalla.
window.OPCIONES_CON_PANTALLA = {
  'administracion/Solicitudes': 'compras/solicitudes-de-compra',
  'administracion/Órdenes de compra': 'compras/ordenes-de-compra',
  'administracion/Aprobaciones': 'compras/autorizar-ordenes',
  'contabilidad/Empresas': 'administracion/organizaciones',
  'contabilidad/Parámetros contables': 'contabilidad/parametros',
  'caja-bancos/Anulación de cheques': 'caja-bancos/cheques',
  'caja-bancos/Cheques en circulación': 'caja-bancos/conciliacion-bancaria',
  'facturacion/Cotizaciones': 'facturacion/cotizaciones-venta',
  'facturacion/Pedidos': 'facturacion/cotizaciones-venta',
  'facturacion/Notas de crédito': 'facturacion/notas-de-credito-electronicas',
  'facturacion/Cobros': 'facturacion/recibos',
  'facturacion/Listas de precios': 'facturacion/precios-de-venta',
  'facturacion/Anulación de documentos': 'facturacion/anulacion-de-documentos-dte',
  'facturacion/Antigüedad de saldos': 'facturacion/cxc-antiguedad',
  'compras/Aprobación de órdenes de compra': 'compras/autorizar-ordenes',
  'compras/Anulación de documentos': 'compras/facturas-compra'
};
