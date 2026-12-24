/**
 * Motor centralizado de Bitácora de Auditoría del Sistema.
 * Registra eventos con severidad automática, usuario_id, rol real, IP/dispositivo
 * y comparación forense de cambios (datos_antes / datos_despues).
 */

const { getDb } = require('./db');

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'smtp_pass',
  'token',
  'secret',
  'auth-token'
]);

// Cache ligero en memoria para nombres de roles (id -> nombre)
let roleNameCache = null;

function resolveRoleName(db, rolId, fallbackRol) {
  if (fallbackRol && !['Usuario', 'Operación', 'Jefe', 'Mantenimiento'].includes(fallbackRol)) {
    return fallbackRol;
  }
  if (!rolId) return fallbackRol || 'Sistema';
  try {
    if (!roleNameCache) {
      const rows = db.prepare('SELECT id, nombre FROM roles').all();
      roleNameCache = {};
      for (const r of rows) roleNameCache[Number(r.id)] = r.nombre;
    }
    return roleNameCache[Number(rolId)] || fallbackRol || `Rol #${rolId}`;
  } catch (e) {
    return fallbackRol || 'Usuario';
  }
}

/**
 * Clasifica automáticamente la severidad de un evento ('info' | 'advertencia' | 'critico')
 */
function inferSeverity(accion = '', modulo = '', descripcion = '') {
  const a = String(accion).toLowerCase();
  const m = String(modulo).toLowerCase();
  const d = String(descripcion).toLowerCase();

  if (
    a.includes('eliminar') ||
    a.includes('delete') ||
    a.includes('fallido') ||
    a.includes('cancelar') ||
    a.includes('bloqueo ip') ||
    d.includes('eliminó') ||
    d.includes('forzó la eliminación')
  ) {
    return 'critico';
  }

  if (
    a.includes('rechaz') ||
    a.includes('devolver') ||
    a.includes('exportar') ||
    a.includes('permiso') ||
    a.includes('archivar') ||
    a.includes('configuración') ||
    a.includes('status') ||
    m.includes('permisos') ||
    m.includes('seguridad') ||
    d.includes('inactivo') ||
    d.includes('excepción') ||
    d.includes('conflicto')
  ) {
    return 'advertencia';
  }

  return 'info';
}

/**
 * Limpia campos sensibles o payloads pesados (firmas en base64, contraseñas) antes de guardar JSON
 */
function sanitizeAuditPayload(payload) {
  if (payload === null || payload === undefined) return null;
  if (typeof payload === 'string') {
    try {
      const parsed = JSON.parse(payload);
      return JSON.stringify(cleanObject(parsed));
    } catch {
      return payload.length > 4000 ? payload.slice(0, 4000) + '…' : payload;
    }
  }
  if (typeof payload === 'object') {
    try {
      return JSON.stringify(cleanObject(payload));
    } catch {
      return null;
    }
  }
  return String(payload);
}

function cleanObject(val, depth = 0) {
  if (val === null || val === undefined) return val;
  if (depth > 4) return '[Objeto anidado]';
  if (Array.isArray(val)) {
    if (val.length > 30) {
      return [...val.slice(0, 30).map(v => cleanObject(v, depth + 1)), `... (+${val.length - 30} ítems)`];
    }
    return val.map(v => cleanObject(v, depth + 1));
  }
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      const lowerK = k.toLowerCase();
      if (SENSITIVE_KEYS.has(lowerK) || lowerK.includes('password')) {
        out[k] = '[PROTEGIDO]';
      } else if (typeof v === 'string' && (v.startsWith('data:image/') || (lowerK.includes('firma') && v.length > 120))) {
        out[k] = '[Firma Digital Registrada]';
      } else if (typeof v === 'string' && v.length > 1000) {
        out[k] = v.slice(0, 1000) + '…';
      } else {
        out[k] = cleanObject(v, depth + 1);
      }
    }
    return out;
  }
  return val;
}

/**
 * Extrae IP y dispositivo legible desde un objeto Request de Next.js
 */
function extractClientMeta(request, manualIp = null, manualDevice = null) {
  let ip = manualIp;
  let dispositivo = manualDevice;
  if (request && request.headers) {
    const forwardedFor = request.headers.get('x-forwarded-for');
    const realIp = request.headers.get('x-real-ip');
    ip = ip || forwardedFor?.split(',')[0]?.trim() || realIp || '127.0.0.1';
    const rawUa = dispositivo || request.headers.get('user-agent') || 'Desconocido';
    dispositivo = parseUserAgent(rawUa);
  }
  return { ip: ip || '127.0.0.1', dispositivo: dispositivo || 'Sistema Interno' };
}

/**
 * Etiquetas legibles para los campos que aparecen en los cambios Antes / Después
 */
const FIELD_LABELS = {
  nombre: 'Nombre', email: 'Correo', rol_id: 'Rol', rol: 'Rol', ciudad_id: 'Ciudad', pdv_id: 'Punto de Venta',
  pdv: 'Punto de Venta', activo: 'Estado', deleted: 'Eliminado', password_cambiado: 'Contraseña',
  password_actualizado: 'Contraseña', recibir_correos: 'Recibir correos', firma: 'Firma digital',
  direccion: 'Dirección', hora_apertura: 'Hora apertura', hora_cierre: 'Hora cierre',
  marca: 'Marca', modelo: 'Modelo', serie: 'Serie', estado: 'Estado', estado_id: 'Estado',
  prioridad: 'Prioridad', tecnico_id: 'Técnico', tecnico: 'Técnico', fecha_programada: 'Fecha programada',
  descripcion: 'Descripción', observaciones: 'Observaciones', area_hallazgo: 'Área hallazgo',
  solucion_aplicada: 'Solución aplicada', motivo: 'Motivo', motivo_devolucion: 'Motivo devolución',
  observaciones_aprobacion: 'Observaciones aprobación', comentarios_jefe: 'Comentarios jefe',
  version: 'Versión', version_checklist: 'Versión checklist', total_items: 'Total ítems',
  smtp_host: 'Servidor SMTP', smtp_port: 'Puerto SMTP', smtp_user: 'Correo remitente SMTP',
  modulo: 'Permiso/Módulo', permitido: 'Permitido', valor: 'Calificación', area_id: 'Área',
  area: 'Área', area_registro: 'Área registro', tipo_mantenimiento: 'Tipo mantenimiento',
  quien_recibe: 'Quién recibe', cedula: 'Cédula', cedula_recibe: 'Cédula', cargo: 'Cargo', ciudad: 'Ciudad',
  nombre_entrega: 'Quién entrega', cedula_entrega: 'Cédula quien entrega', cantidad_equipos: 'Cantidad equipos',
  tipo_ubicacion: 'Tipo ubicación', proximo_mantenimiento: 'Próximo mantenimiento',
  ultimo_mantenimiento: 'Último mantenimiento', responsable_id: 'Responsable', categoria_id: 'Categoría',
  motivo_id: 'Motivo bloqueo', fecha: 'Fecha', hora_inicio: 'Hora inicio', hora_fin: 'Hora fin',
  urgencia: 'Urgencia', titulo: 'Título', sticker: 'Sticker', activo_fijo: 'Activo fijo', referencia: 'Referencia',
  numero_oc: 'No. Orden (OC)', proveedor_nombre: 'Proveedor', proveedor_nit: 'NIT Proveedor', nit: 'NIT',
  telefono: 'Teléfono', contacto: 'Contacto', cotizacion_no: 'Cotización No.', forma_pago: 'Forma de pago',
  moneda: 'Moneda', tipo_calculo: 'Régimen cálculo', subtotal: 'Subtotal', descuento_total: 'Descuento',
  iva_total: 'IVA Total', total: 'Total (COP)', area_solicitante: 'Área / PDV solicitante',
  lugar_entrega: 'Lugar de entrega', tipo_evento: 'Tipo de evento', codigo_reserva: 'Código de reserva',
  notificar_email: 'Correo notificado', override_justificacion: 'Justificación excepción',
  copiado_desde_rol_id: 'Duplicado desde cargo'
};

const ID_LOOKUPS = {
  rol_id: ['roles', 'nombre'],
  ciudad_id: ['ciudades', 'nombre'],
  pdv_id: ['pdv', 'nombre'],
  area_id: ['areas', 'nombre'],
  estado_id: ['estados_pdv', 'nombre'],
  tecnico_id: ['users', 'nombre'],
  responsable_id: ['users', 'nombre'],
  categoria_id: ['categorias_visita', 'nombre'],
  motivo_id: ['motivos_bloqueo', 'nombre']
};

const PASSWORD_KEYS = new Set(['password', 'password_hash', 'password_cambiado', 'password_actualizado', 'smtp_pass']);

function humanizeKey(key) {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const clean = String(key).replace(/^dt_/, '').replace(/_/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function lookupName(db, key, val) {
  const cfg = ID_LOOKUPS[key];
  if (!cfg || val === null || val === undefined || val === '') return null;
  try {
    const row = db.prepare(`SELECT ${cfg[1]} as n FROM ${cfg[0]} WHERE id = ?`).get(val);
    if (row?.n) return String(row.n).replace(/\|/g, '').trim();
  } catch {}
  return null;
}

function formatChangeValue(db, key, val) {
  if (val === null || val === undefined || val === '') return '(vacío)';
  if (PASSWORD_KEYS.has(key)) return val === true || val === 1 || val === 'true' ? 'Actualizada' : (val === false || val === 0 ? 'Sin cambio' : '[PROTEGIDO]');
  if (key === 'activo') return (val === true || val === 1 || val === '1') ? 'Activo' : 'Inactivo';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  const named = lookupName(db, key, val);
  if (named) return named;
  if (typeof val === 'object') {
    const s = JSON.stringify(val);
    return s.length > 120 ? s.slice(0, 120) + '…' : s;
  }
  const s = String(val);
  return s.length > 160 ? s.slice(0, 160) + '…' : s;
}

function toObject(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    try { const p = JSON.parse(v); return p && typeof p === 'object' && !Array.isArray(p) ? p : null; } catch { return null; }
  }
  return typeof v === 'object' && !Array.isArray(v) ? v : null;
}

/**
 * Construye la lista de cambios campo por campo con etiquetas y nombres legibles.
 * Devuelve [{ key, campo, antes, despues, changed, mode }], con los campos modificados primero.
 */
function buildChangeList(db, antesRaw, despuesRaw) {
  const antes = toObject(antesRaw);
  const despues = toObject(despuesRaw);
  if (!antes && !despues) return [];

  let entries = [];
  if (antes && despues) {
    const keys = [...new Set([...Object.keys(antes), ...Object.keys(despues)])];
    entries = keys.map(k => {
      const a = antes[k];
      const d = despues[k];
      const changed = JSON.stringify(a ?? null) !== JSON.stringify(d ?? null) && d !== undefined;
      return {
        key: humanizeKey(k),
        campo: k,
        antes: a === undefined ? '—' : formatChangeValue(db, k, a),
        despues: d === undefined ? formatChangeValue(db, k, a) : formatChangeValue(db, k, d),
        changed,
        mode: 'diff'
      };
    });
    entries.sort((x, y) => Number(y.changed) - Number(x.changed));
  } else if (despues) {
    entries = Object.entries(despues).map(([k, v]) => ({
      key: humanizeKey(k), campo: k, antes: null, despues: formatChangeValue(db, k, v), changed: true, mode: 'after_only'
    }));
  } else {
    entries = Object.entries(antes).map(([k, v]) => ({
      key: humanizeKey(k), campo: k, antes: formatChangeValue(db, k, v), despues: 'Eliminado', changed: true, mode: 'before_only'
    }));
  }
  return entries;
}

/**
 * Resumen corto en texto: Correo: "a@x.com" → "b@x.com" · Rol: "Auxiliar" → "Jefe"
 */
function buildChangeSummary(entries, max = 6) {
  const changed = (entries || []).filter(e => e.mode === 'diff' && e.changed);
  if (changed.length === 0) return '';
  const parts = changed.slice(0, max).map(e => {
    if (PASSWORD_KEYS.has(e.campo)) return `${e.key}: actualizada`;
    return `${e.key}: "${e.antes}" → "${e.despues}"`;
  });
  if (changed.length > max) parts.push(`+${changed.length - max} campo(s) más`);
  return parts.join(' · ');
}

/**
 * Registra una acción de auditoría en la base de datos.
 * Es silenciosa: si falla, no interrumpe el flujo principal.
 */
function logAudit({
  user = null,
  usuario = null,
  usuario_id = null,
  rol = null,
  accion,
  modulo,
  descripcion,
  registro_afectado = null,
  severidad = null,
  datos_antes = null,
  datos_despues = null,
  request = null,
  ip = null,
  dispositivo = null
}) {
  try {
    const db = getDb();
    const { ip: finalIp, dispositivo: finalDevice } = extractClientMeta(request, ip, dispositivo);

    const finalUserId = usuario_id ?? user?.id ?? null;
    const rawName = usuario || user?.nombre || 'Sistema';
    const finalUsuario = String(rawName).replace(/\|/g, '').trim() || 'Sistema';
    const finalRol = resolveRoleName(db, user?.rol_id, rol || user?.rol_nombre);
    const finalSeveridad = severidad || inferSeverity(accion, modulo, descripcion);

    const cleanAntes = sanitizeAuditPayload(datos_antes);
    const cleanDespues = sanitizeAuditPayload(datos_despues);

    // Añadir a la descripción el detalle legible de qué cambió (de qué valor a qué valor)
    let finalDescripcion = descripcion;
    if (cleanAntes && cleanDespues) {
      const summary = buildChangeSummary(buildChangeList(db, cleanAntes, cleanDespues));
      if (summary) {
        finalDescripcion = `${descripcion} — Cambios: ${summary}`;
      } else {
        finalDescripcion = `${descripcion} — (sin cambios en los valores)`;
      }
    }
    if (finalDescripcion && finalDescripcion.length > 1500) {
      finalDescripcion = finalDescripcion.slice(0, 1500) + '…';
    }

    db.prepare(`
      INSERT INTO audit_logs (
        usuario, usuario_id, rol, accion, modulo, descripcion,
        registro_afectado, severidad, datos_antes, datos_despues,
        ip, dispositivo, fecha
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `).run(
      finalUsuario,
      finalUserId,
      finalRol,
      accion,
      modulo,
      finalDescripcion,
      registro_afectado ? String(registro_afectado) : null,
      finalSeveridad,
      cleanAntes,
      cleanDespues,
      finalIp,
      finalDevice
    );
  } catch (err) {
    console.error('[AUDIT ERROR]', err.message);
  }
}

/**
 * Convierte un User-Agent largo en algo legible.
 */
function parseUserAgent(ua) {
  if (!ua) return 'Desconocido';
  // Si ya viene formateado corto (ej. "Chrome en Windows"), devolverlo tal cual
  if (ua.length < 40 && ua.includes(' en ')) return ua;

  let browser = 'Navegador';
  let os = 'Sistema';

  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('OPR/') || ua.includes('Opera')) browser = 'Opera';
  else if (ua.includes('Chrome') && !ua.includes('Edg')) browser = 'Chrome';
  else if (ua.includes('Firefox')) browser = 'Firefox';
  else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari';

  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
  else if (ua.includes('Mac OS')) os = 'MacOS';
  else if (ua.includes('Linux')) os = 'Linux';

  return `${browser} en ${os}`;
}

module.exports = {
  logAudit,
  inferSeverity,
  sanitizeAuditPayload,
  extractClientMeta,
  parseUserAgent,
  resolveRoleName,
  buildChangeList,
  buildChangeSummary
};
