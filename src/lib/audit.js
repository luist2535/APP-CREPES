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
      descripcion,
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
  resolveRoleName
};
