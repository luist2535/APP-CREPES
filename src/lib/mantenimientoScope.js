// Alcance por módulo para tickets: Mantenimiento (MT) y Sistemas (ST) son módulos independientes
// que comparten la misma tabla `mantenimientos` y se diferencian por el prefijo del ticket.
import { hasPermission, hasActionPermission } from './auth';

export const ROLES_JEFE_POR_MODULO = {
  mantenimiento: [1, 4], // Admin + Jefe/Supervisor Mantenimiento
  sistemas: [1, 9],      // Admin + Jefe Sistemas
};

export const PREFIJO_POR_MODULO = { mantenimiento: 'MT', sistemas: 'ST' };

export function moduloDePrefijo(prefijo) {
  return String(prefijo || '').toUpperCase() === 'ST' ? 'sistemas' : 'mantenimiento';
}

export function prefijoDeAreaRegistro(areaRegistro) {
  const areaSistemas = ['sistemas', 'system', 'it', 'tecnologia', 'tecnología', 'st'];
  return areaSistemas.includes(String(areaRegistro || '').toLowerCase().trim()) ? 'ST' : 'MT';
}

export function esAdminDeModulo(user, modulo, db) {
  const rolInt = parseInt(user?.rol_id || 0);
  return (
    ROLES_JEFE_POR_MODULO[modulo]?.includes(rolInt) ||
    hasActionPermission(user, modulo, 'gestionar_tablero', db) ||
    hasActionPermission(user, modulo, 'asignar_tickets', db)
  );
}

export function prefijosPermitidos(user, db) {
  const out = [];
  if (hasPermission(user, 'mantenimiento', db)) out.push('MT');
  if (hasPermission(user, 'sistemas', db)) out.push('ST');
  return out;
}
