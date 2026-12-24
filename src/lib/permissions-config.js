// Fuente única de verdad para Roles, Módulos y Acciones Granulares (Cliente + Servidor)

const DEFAULT_ROLE_PERMISSIONS = {
  1: ['dashboard', 'territorial', 'calendario', 'visitas', 'bloqueos', 'equipos', 'mantenimiento', 'sistemas', 'solicitudes', 'reportes', 'archivos', 'admin', 'actas_entrega', 'calidad-bpm', 'plantillas', 'auditoria', 'ordenes_compra'],
  2: ['dashboard', 'territorial', 'calendario', 'visitas', 'bloqueos', 'equipos', 'mantenimiento', 'sistemas', 'solicitudes', 'reportes', 'archivos', 'actas_entrega', 'calidad-bpm', 'plantillas', 'ordenes_compra'],
  3: ['dashboard', 'calendario', 'visitas', 'mantenimiento', 'sistemas', 'reportes', 'archivos', 'plantillas'],
  4: ['dashboard', 'calendario', 'visitas', 'equipos', 'mantenimiento', 'sistemas', 'solicitudes', 'reportes', 'archivos', 'actas_entrega', 'plantillas'],
  5: ['dashboard', 'calendario', 'visitas', 'mantenimiento', 'sistemas', 'reportes', 'archivos', 'calidad-bpm', 'plantillas'],
  6: ['dashboard', 'calendario', 'visitas', 'mantenimiento', 'sistemas', 'reportes', 'archivos', 'plantillas'],
  7: ['dashboard', 'calendario', 'visitas', 'sistemas', 'reportes', 'archivos', 'plantillas'],
  8: ['dashboard', 'territorial', 'calendario', 'sistemas', 'reportes', 'archivos', 'ordenes_compra'],
  9: ['dashboard', 'calendario', 'visitas', 'equipos', 'sistemas', 'mantenimiento', 'solicitudes', 'reportes', 'archivos', 'actas_entrega', 'plantillas', 'auditoria', 'ordenes_compra'],
  10: ['dashboard', 'calendario', 'visitas', 'sistemas', 'archivos'],
  11: ['dashboard', 'calendario', 'visitas', 'sistemas', 'archivos'],
  12: ['dashboard', 'calendario', 'visitas', 'equipos', 'mantenimiento', 'solicitudes', 'archivos', 'actas_entrega'],
  13: ['dashboard', 'calendario', 'visitas', 'mantenimiento', 'sistemas', 'archivos', 'calidad-bpm', 'plantillas'],
  14: ['dashboard', 'calendario', 'visitas', 'sistemas', 'archivos'],
  15: ['dashboard', 'calendario', 'visitas', 'sistemas', 'archivos'],
  16: ['dashboard', 'calendario', 'visitas', 'equipos', 'sistemas', 'solicitudes', 'archivos', 'actas_entrega'],
  17: ['dashboard', 'calendario', 'visitas', 'mantenimiento', 'sistemas', 'solicitudes', 'archivos']
};

const MODULE_DEFINITIONS = [
  { key: 'dashboard', nombre: 'Dashboard Principal', icon: '📊', desc: 'Vista general de indicadores y estadísticas' },
  { key: 'visitas', nombre: 'Checklists e Inspecciones', icon: '📋', desc: 'Realización y consulta de auditorías y visitas' },
  { key: 'calendario', nombre: 'Calendario y Programación', icon: '📅', desc: 'Cronograma de inspecciones y agendas del equipo' },
  { key: 'mantenimiento', nombre: 'Mantenimiento Físico y Equipos (MT)', icon: '🛠️', desc: 'Gestión de tickets MT, asignación de técnicos de mantenimiento y novedades locativas' },
  { key: 'sistemas', nombre: 'Sistemas y Soporte TI (ST)', icon: '💻', desc: 'Gestión de tickets ST, soporte POS/Aloha, redes, servidores, equipos TI y solicitudes de puntos' },
  { key: 'calidad-bpm', nombre: 'Matriz BPM Calidad', icon: '🧪', desc: 'Evaluación semanal BPM por áreas operativas y exportación' },
  { key: 'equipos', nombre: 'Escanear / Hoja de Vida', icon: '📷', desc: 'Escaneo QR de equipos y consulta técnica' },
  { key: 'reportes', nombre: 'Analítica y Reportes', icon: '📈', desc: 'Exportaciones de Excel y reportes estadísticos' },
  { key: 'territorial', nombre: 'Gestión Territorial / Mapa', icon: '🗺️', desc: 'Mapa interactivo y distribución por zonas' },
  { key: 'bloqueos', nombre: 'Bloqueos de Horario', icon: '⏰', desc: 'Restricciones y bloqueos en el calendario de agendas' },
  { key: 'archivos', nombre: 'Repositorio Documental', icon: '📁', desc: 'Biblioteca de documentos, manuales y evidencias' },
  { key: 'actas_entrega', nombre: 'Actas de Entrega de Equipos', icon: '📝', desc: 'Creación y gestión de actas digitales TEC-F-03' },
  { key: 'ordenes_compra', nombre: 'Órdenes de Compra (CP-F-CWB-01)', icon: '🧾', desc: 'Formulario administrativo de órdenes de compra con costos, imágenes y exportación Excel' },
  { key: 'plantillas', nombre: 'Plantillas de Visitas', icon: '⚙️', desc: 'Edición y configuración de ítems o checklists' },
  { key: 'auditoria', nombre: 'Bitácora de Sistema', icon: '🛡️', desc: 'Monitoreo en vivo de accesos, cambios antes/después y seguridad TI' },
  { key: 'admin', nombre: 'Configuración del Sistema', icon: '⚙️', desc: 'Administración de usuarios, PDVs y áreas funcionales' }
];

const GRANULAR_MODULE_ACTIONS = {
  mantenimiento: [
    { key: 'exportar_excel', label: 'Exportar reportes de mantenimiento (MT) a Excel' },
    { key: 'ver_asignados', label: 'Ver y ejecutar tickets MT asignados o reportados' },
    { key: 'crear_hallazgo', label: 'Reportar novedades / solicitar soporte de Mantenimiento (MT)' },
    { key: 'gestionar_tablero', label: 'Acceso al Tablero general MT y vista de todos los tickets' },
    { key: 'asignar_tickets', label: 'Crear tickets administrativos MT y asignar técnicos' },
    { key: 'ver_indicadores', label: 'Acceso a Indicadores (KPIs) de Mantenimiento (MT)' },
    { key: 'generar_pdf', label: 'Generar e imprimir reporte PDF de Mantenimiento' }
  ],
  sistemas: [
    { key: 'exportar_excel', label: 'Exportar reportes de Sistemas (ST) a Excel' },
    { key: 'ver_asignados', label: 'Ver y ejecutar tickets ST asignados o reportados' },
    { key: 'crear_hallazgo', label: 'Reportar novedades / solicitar soporte de Sistemas TI (ST)' },
    { key: 'gestionar_tablero', label: 'Acceso al Tablero general ST y vista de todos los tickets' },
    { key: 'asignar_tickets', label: 'Crear tickets administrativos ST y asignar técnicos de Sistemas' },
    { key: 'ver_indicadores', label: 'Acceso a Indicadores (KPIs) de Sistemas (ST)' },
    { key: 'generar_pdf', label: 'Generar e imprimir reporte PDF de Sistemas' }
  ],
  archivos: [
    { key: 'ver_fotos', label: 'Ver fotografías' },
    { key: 'subir_fotos', label: 'Subir fotografías' },
    { key: 'ver_documentos', label: 'Ver documentos' },
    { key: 'subir_documentos', label: 'Subir documentos' },
    { key: 'descargar_documentos', label: 'Descargar documentos' },
    { key: 'eliminar_documentos', label: 'Eliminar documentos' },
    { key: 'ver_evidencias_pdv', label: 'Visualizar evidencias por punto de venta' },
    { key: 'admin_carpetas', label: 'Administrar carpetas' },
    { key: 'editar_archivos', label: 'Editar archivos' },
    { key: 'compartir_archivos', label: 'Compartir archivos' }
  ],
  visitas: [
    { key: 'crear', label: 'Crear / Programar inspecciones' },
    { key: 'evaluar', label: 'Realizar y responder checklists' },
    { key: 'editar', label: 'Editar visitas existentes' },
    { key: 'eliminar', label: 'Eliminar visitas' },
    { key: 'firmar_tecnico', label: 'Firmar como Técnico / Auxiliar' },
    { key: 'firmar_jefe', label: 'Autorizar / Firmar como Jefe' },
    { key: 'exportar', label: 'Exportar checklist a Excel/PDF' }
  ],
  reportes: [
    { key: 'ver_kpis', label: 'Ver indicadores gerenciales (KPIs)' },
    { key: 'ver_detalle', label: 'Ver detalle individual por visita' },
    { key: 'exportar_excel', label: 'Exportar reportes a Excel' },
    { key: 'exportar_pdf', label: 'Exportar reportes a PDF' },
    { key: 'calidad_avanzado', label: 'Acceder a Analítica Avanzada y Comportamiento de Calidad' }
  ],
  equipos: [
    { key: 'escanear', label: 'Escanear códigos QR' },
    { key: 'editar_hoja_vida', label: 'Editar hoja de vida y especificaciones de equipos' },
    { key: 'eliminar', label: 'Eliminar equipos del catálogo' }
  ],
  ordenes_compra: [
    { key: 'crear', label: 'Crear / emitir nuevas Órdenes de Compra' },
    { key: 'editar', label: 'Editar Órdenes de Compra existentes' },
    { key: 'editar_numero_oc', label: 'Editar / personalizar el Número de Orden (No. Orden / consecutivo OC)' },
    { key: 'aprobar', label: 'Aprobar / marcar como Hecha y adjuntar firma' },
    { key: 'exportar_excel', label: 'Descargar formato oficial CP-F-CWB-01 (.xlsx)' },
    { key: 'gestionar_proveedores', label: 'Crear y editar proveedores en el directorio' },
    { key: 'ver_reportes', label: 'Consultar Reporte y Analítica de Órdenes de Compra' },
    { key: 'eliminar', label: 'Eliminar Órdenes de Compra' }
  ],
  calendario: [
    { key: 'programar_visita', label: 'Programar visitas operativas en Puntos de Venta' },
    { key: 'reservar_sala', label: 'Reservar Sala de Juntas (Logika)' },
    { key: 'generar_imagen_sala', label: 'Generar imagen PNG de reserva para WhatsApp' },
    { key: 'cancelar_eventos', label: 'Cancelar / eliminar eventos y reservas de otros usuarios' }
  ],
  actas_entrega: [
    { key: 'crear', label: 'Crear nuevas Actas de Entrega TEC-F-03' },
    { key: 'firmar_remoto', label: 'Enviar enlaces de firma remota (Netlify)' },
    { key: 'exportar_excel', label: 'Descargar Excel oficial de Actas de Entrega' },
    { key: 'eliminar', label: 'Eliminar Actas de Entrega' }
  ],
  auditoria: [
    { key: 'registrar_novedad_ti', label: 'Registrar incidentes o novedades operativas TI' },
    { key: 'exportar', label: 'Exportar bitácora a Excel (.xlsx) y CSV' },
    { key: 'backup_bd', label: 'Descargar respaldo en caliente de Base de Datos (.sqlite)' },
    { key: 'archivar', label: 'Ejecutar archivado histórico de registros antiguos' }
  ]
};

function checkDefaultActionPermission(rolId, modulo, accion) {
  const rolInt = parseInt(rolId);
  if (rolInt === 1) return true;

  if (modulo === 'mantenimiento') {
    if (accion === 'exportar_excel' || accion === 'asignar_tickets') {
      return [1, 4].includes(rolInt);
    }
    if (accion === 'ver_asignados' || accion === 'crear_hallazgo') {
      return true;
    }
    if (accion === 'gestionar_tablero' || accion === 'ver_indicadores') {
      return [1, 2, 4].includes(rolInt);
    }
  }

  if (modulo === 'sistemas') {
    if (accion === 'exportar_excel' || accion === 'asignar_tickets') {
      return [1, 9].includes(rolInt);
    }
    if (accion === 'ver_asignados' || accion === 'crear_hallazgo') {
      return true;
    }
    if (accion === 'gestionar_tablero' || accion === 'ver_indicadores') {
      return [1, 2, 9].includes(rolInt);
    }
  }

  if (modulo === 'visitas') {
    if (accion === 'crear') {
      return [1, 2, 3, 4, 5, 6, 7, 9].includes(rolInt);
    }
    if (accion === 'evaluar' || accion === 'firmar_tecnico') {
      return [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16].includes(rolInt);
    }
    if (accion === 'firmar_jefe' || accion === 'eliminar') {
      return [1, 2, 3, 4, 5, 6, 7, 9].includes(rolInt);
    }
    return true;
  }

  if (modulo === 'auditoria') {
    if (accion === 'archivar') {
      return rolInt === 1;
    }
    if (accion === 'backup_bd') {
      return [1, 9].includes(rolInt);
    }
    return true;
  }

  if (modulo === 'calendario') {
    if (accion === 'programar_visita') {
      return [1, 5, 13].includes(rolInt);
    }
    if (accion === 'cancelar_eventos') {
      return [1, 2, 3, 4, 5, 6, 7, 9].includes(rolInt);
    }
    return true;
  }

  if (modulo === 'solicitudes' && accion === 'eliminar') {
    return [1, 2].includes(rolInt);
  }

  const sensitiveActions = ['eliminar', 'eliminar_documentos', 'admin_carpetas', 'firmar_jefe', 'editar_numero_oc'];
  if (sensitiveActions.includes(accion)) {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9].includes(rolInt);
  }

  return true;
}

function checkClientPermission(user, modulo) {
  if (!user || !user.rol_id) return false;
  const rolInt = parseInt(user.rol_id);
  if (rolInt === 1) return true;

  if (user.permisos_adicionales && user.permisos_adicionales[modulo] !== undefined) {
    return Boolean(user.permisos_adicionales[modulo].permitido);
  }

  const defaults = DEFAULT_ROLE_PERMISSIONS[rolInt] || ['dashboard'];
  return defaults.includes(modulo);
}

function checkClientActionPermission(user, modulo, accion) {
  if (!user || !user.rol_id) return false;
  const rolInt = parseInt(user.rol_id);
  if (rolInt === 1) return true;

  if (!checkClientPermission(user, modulo)) return false;

  const actionKey = `${modulo}.${accion}`;
  if (user.permisos_adicionales && user.permisos_adicionales[actionKey] !== undefined) {
    return Boolean(user.permisos_adicionales[actionKey].permitido);
  }

  return checkDefaultActionPermission(rolInt, modulo, accion);
}

module.exports = {
  DEFAULT_ROLE_PERMISSIONS,
  MODULE_DEFINITIONS,
  GRANULAR_MODULE_ACTIONS,
  checkDefaultActionPermission,
  checkClientPermission,
  checkClientActionPermission
};
