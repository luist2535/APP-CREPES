const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("CRITICAL ERROR: JWT_SECRET environment variable is not set. Authentication will fail.");
  // Uncomment the following line in strict production:
  // throw new Error("JWT_SECRET environment variable is not set.");
}
const JWT_EXPIRES_IN = '8h'; // Alineado con maxAge de la cookie (28800s = 8h)

function generateToken(user) {
  return jwt.sign(
    { 
      id: user.id, 
      email: user.email, 
      rol_id: user.rol_id,
      nombre: user.nombre,
      ciudad_id: user.ciudad_id,
      pdv_id: user.pdv_id
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function comparePassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

function getUserFromRequest(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const cookies = Object.fromEntries(
    cookieHeader.split('; ').filter(Boolean).map(c => {
      const [key, ...rest] = c.split('=');
      return [key, rest.join('=')];
    })
  );
  
  const token = cookies['auth-token'];
  if (!token) return null;
  
  const decoded = verifyToken(token);
  if (!decoded) return null;

  // Verificar si el token fue revocado (logout)
  try {
    const crypto = require('crypto');
    const { getDb } = require('@/lib/db');
    const db = getDb();
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const revoked = db.prepare('SELECT id FROM revoked_tokens WHERE token_hash = ?').get(tokenHash);
    if (revoked) return null;
  } catch (e) {
    // Si falla la verificación de revocación, permitir (no bloquear por error de DB)
  }

  return decoded;
}

/**
 * Revoca un token JWT (lo invalida antes de su expiración natural)
 */
function revokeToken(token) {
  try {
    const crypto = require('crypto');
    const { getDb } = require('@/lib/db');
    const db = getDb();
    const decoded = jwt.decode(token);
    if (!decoded) return;
    
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(decoded.exp * 1000).toISOString();
    
    db.prepare(
      'INSERT OR IGNORE INTO revoked_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
    ).run(tokenHash, decoded.id || null, expiresAt);

    // Limpiar tokens expirados (mantenimiento)
    db.prepare("DELETE FROM revoked_tokens WHERE expires_at < datetime('now', 'localtime')").run();
  } catch (e) {
    console.error('Error revocando token:', e);
  }
}

/**
 * Rate limiting persistente usando SQLite
 * @returns {{ allowed: boolean, remaining: number, retryAfter: number }}
 */
function checkRateLimit(ip, email, maxAttempts = 5, windowMinutes = 15) {
  try {
    const { getDb } = require('@/lib/db');
    const db = getDb();
    
    // Contar intentos fallidos en la ventana de tiempo
    const count = db.prepare(`
      SELECT COUNT(*) as c FROM login_attempts 
      WHERE ip = ? AND success = 0 
      AND created_at > datetime('now', 'localtime', ?)
    `).get(ip, `-${windowMinutes} minutes`);
    
    const attempts = count?.c || 0;
    
    if (attempts >= maxAttempts) {
      // Calcular cuándo se libera
      const oldest = db.prepare(`
        SELECT created_at FROM login_attempts 
        WHERE ip = ? AND success = 0 
        AND created_at > datetime('now', 'localtime', ?)
        ORDER BY created_at ASC LIMIT 1
      `).get(ip, `-${windowMinutes} minutes`);
      
      return { allowed: false, remaining: 0, retryAfter: windowMinutes };
    }
    
    return { allowed: true, remaining: maxAttempts - attempts, retryAfter: 0 };
  } catch (e) {
    return { allowed: true, remaining: 5, retryAfter: 0 }; // Fail open
  }
}

/**
 * Registra un intento de login en la tabla persistente
 */
function recordLoginAttempt(ip, email, success) {
  try {
    const { getDb } = require('@/lib/db');
    const db = getDb();
    db.prepare(
      'INSERT INTO login_attempts (ip, email, success) VALUES (?, ?, ?)'
    ).run(ip, email || null, success ? 1 : 0);
    
    // Si fue exitoso, limpiar intentos fallidos previos de esa IP
    if (success) {
      db.prepare(
        "DELETE FROM login_attempts WHERE ip = ? AND success = 0"
      ).run(ip);
    }
    
    // Limpiar registros antiguos (más de 1 hora)
    db.prepare(
      "DELETE FROM login_attempts WHERE created_at < datetime('now', 'localtime', '-1 hour')"
    ).run();
  } catch (e) {
    console.error('Error registrando intento de login:', e);
  }
}

function getUserAssignedCityId(user, db) {
  if (!user || !user.id) return null;
  let ciudadId = user.ciudad_id ? parseInt(user.ciudad_id) : null;
  let ciudadNombre = user.ciudad_nombre || '';

  if (db && user.id) {
    try {
      const row = db.prepare(`
        SELECT u.ciudad_id, c.nombre as ciudad_nombre 
        FROM users u 
        LEFT JOIN ciudades c ON u.ciudad_id = c.id 
        WHERE u.id = ?
      `).get(user.id);
      if (row) {
        ciudadId = row.ciudad_id ? parseInt(row.ciudad_id) : null;
        ciudadNombre = row.ciudad_nombre || '';
      }
    } catch (e) {}
  }

  if (!ciudadId || isNaN(ciudadId)) return null;
  const nom = ciudadNombre.toLowerCase();
  if (nom.includes('nacional') || nom.includes('todas') || nom === 'colombia') {
    return null;
  }
  return ciudadId;
}

const {
  DEFAULT_ROLE_PERMISSIONS,
  MODULE_DEFINITIONS,
  GRANULAR_MODULE_ACTIONS,
  checkDefaultActionPermission
} = require('./permissions-config');

function getUserCustomPermissions(rolId, db) {
  if (!rolId || !db) return {};
  try {
    const rows = db.prepare('SELECT modulo, permitido, otorgado_por, updated_at FROM roles_permisos_adicionales WHERE rol_id = ?').all(parseInt(rolId));
    const result = {};
    rows.forEach(r => {
      result[r.modulo] = {
        permitido: Boolean(r.permitido),
        otorgado_por: r.otorgado_por || 'Administrador',
        updated_at: r.updated_at
      };
    });
    return result;
  } catch (e) {
    return {};
  }
}

function hasPermission(user, modulo, db) {
  if (!user || !user.rol_id) return false;
  const rolInt = parseInt(user.rol_id);
  if (rolInt === 1) return true; // Administrador tiene acceso total

  // Check database for custom role overrides first
  if (db) {
    try {
      const custom = db.prepare('SELECT permitido FROM roles_permisos_adicionales WHERE rol_id = ? AND modulo = ?').get(rolInt, modulo);
      if (custom) {
        return Boolean(custom.permitido);
      }
    } catch (e) {}
  }

  // Check default permissions (para cargos personalizados >17 sin fila explícita, al menos dashboard)
  const defaults = DEFAULT_ROLE_PERMISSIONS[rolInt] || ['dashboard'];
  return defaults.includes(modulo);
}

function hasActionPermission(user, modulo, accion, db) {
  if (!user || !user.rol_id) return false;
  const rolInt = parseInt(user.rol_id);
  if (rolInt === 1) return true; // Administrador maestro tiene acceso total

  // First verify general module access
  if (!hasPermission(user, modulo, db)) return false;

  // Check if there's a specific action override in roles_permisos_adicionales (key: `${modulo}.${accion}`)
  if (db) {
    try {
      const actionKey = `${modulo}.${accion}`;
      const customAction = db.prepare('SELECT permitido FROM roles_permisos_adicionales WHERE rol_id = ? AND modulo = ?').get(rolInt, actionKey);
      if (customAction !== undefined && customAction !== null) {
        return Boolean(customAction.permitido);
      }
    } catch (e) {}
  }

  return checkDefaultActionPermission(rolInt, modulo, accion);
}

module.exports = { 
  generateToken, 
  verifyToken, 
  hashPassword, 
  comparePassword, 
  getUserFromRequest, 
  getUserAssignedCityId,
  DEFAULT_ROLE_PERMISSIONS,
  MODULE_DEFINITIONS,
  GRANULAR_MODULE_ACTIONS,
  getUserCustomPermissions,
  hasPermission,
  hasActionPermission,
  revokeToken,
  checkRateLimit,
  recordLoginAttempt
};
