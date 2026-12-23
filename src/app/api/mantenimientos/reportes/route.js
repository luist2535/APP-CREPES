import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission } from '@/lib/auth';
import { moduloDePrefijo, esAdminDeModulo, prefijosPermitidos } from '@/lib/mantenimientoScope';

function getBogotaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const m = {};
  for (const p of parts) {
    if (p.type !== 'literal') m[p.type] = p.value;
  }
  return `${m.year}-${m.month}-${m.day}`;
}

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { searchParams } = new URL(request.url);
    const rawPrefijo = (searchParams.get('prefijo') || '').toUpperCase().trim();
    const prefijo = rawPrefijo === 'ST' || rawPrefijo === 'MT' ? rawPrefijo : '';

    if (prefijo) {
      const modKey = moduloDePrefijo(prefijo);
      if (!hasPermission(user, modKey, db)) {
        return NextResponse.json({ error: 'No tienes permisos' }, { status: 403 });
      }
    } else if (prefijosPermitidos(user, db).length === 0) {
      return NextResponse.json({ error: 'No tienes permisos' }, { status: 403 });
    }

    const fecha_desde = searchParams.get('fecha_desde');
    const fecha_hasta = searchParams.get('fecha_hasta');
    const pdv_id = searchParams.get('pdv_id');
    const tecnico_id = searchParams.get('tecnico_id');
    const origen = searchParams.get('origen');

    const esAdmin = prefijo
      ? esAdminDeModulo(user, moduloDePrefijo(prefijo), db)
      : (esAdminDeModulo(user, 'mantenimiento', db) || esAdminDeModulo(user, 'sistemas', db));

    let where = 'WHERE 1=1';
    const params = [];

    if (prefijo) {
      where += ' AND m.prefijo = ?';
      params.push(prefijo);
    }

    if (!esAdmin) {
      where += ' AND (m.tecnico_id = ? OR m.user_id_registro = ?)';
      params.push(user.id, user.id);
    }
    if (fecha_desde) { where += ' AND DATE(m.fecha_registro) >= ?'; params.push(fecha_desde); }
    if (fecha_hasta) { where += ' AND DATE(m.fecha_registro) <= ?'; params.push(fecha_hasta); }
    if (pdv_id) { where += ' AND COALESCE(m.pdv_id, e.pdv_id) = ?'; params.push(parseInt(pdv_id, 10)); }
    if (tecnico_id) { where += ' AND m.tecnico_id = ?'; params.push(parseInt(tecnico_id, 10)); }
    if (origen) { where += " AND COALESCE(m.origen, 'admin') = ?"; params.push(origen); }

    const bogotaToday = getBogotaToday();

    const resumen = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN m.estado = 'Pendiente' THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN m.estado = 'Asignado' THEN 1 ELSE 0 END) as asignados,
        SUM(CASE WHEN m.estado = 'En proceso' THEN 1 ELSE 0 END) as en_proceso,
        SUM(CASE WHEN m.estado = 'En espera de repuestos' THEN 1 ELSE 0 END) as en_espera_repuestos,
        SUM(CASE WHEN m.estado IN ('Resuelto', 'Finalizado', 'Por Aprobar') THEN 1 ELSE 0 END) as resueltos,
        SUM(CASE WHEN m.estado IN ('Cerrado', 'Cancelado') THEN 1 ELSE 0 END) as cerrados,
        SUM(CASE WHEN COALESCE(m.origen, 'admin') = 'novedad' THEN 1 ELSE 0 END) as total_novedades,
        SUM(CASE WHEN COALESCE(m.origen, 'admin') = 'admin' THEN 1 ELSE 0 END) as total_admin,
        SUM(CASE WHEN m.fecha_programada IS NOT NULL AND m.fecha_programada < ? AND m.estado NOT IN ('Resuelto','Cerrado','Finalizado','Cancelado') THEN 1 ELSE 0 END) as vencidos
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${where}
    `).get(bogotaToday, ...params);

    const porTipo = db.prepare(`
      SELECT m.tipo_mantenimiento as tipo, COUNT(*) as cantidad
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${where}
      GROUP BY m.tipo_mantenimiento
      ORDER BY cantidad DESC
    `).all(...params);

    const porPrioridad = db.prepare(`
      SELECT m.prioridad, COUNT(*) as cantidad
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${where}
      GROUP BY m.prioridad
      ORDER BY cantidad DESC
    `).all(...params);

    const porPdv = db.prepare(`
      SELECT COALESCE(p.nombre, 'Sin establecimiento') as establecimiento, COUNT(*) as cantidad,
        SUM(CASE WHEN m.estado IN ('Resuelto','Cerrado','Finalizado') THEN 1 ELSE 0 END) as resueltos
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN pdv p ON p.id = COALESCE(m.pdv_id, e.pdv_id)
      ${where}
      GROUP BY COALESCE(p.id, 0), COALESCE(p.nombre, 'Sin establecimiento')
      ORDER BY cantidad DESC
      LIMIT 12
    `).all(...params);

    const porTecnico = db.prepare(`
      SELECT COALESCE(u.nombre, 'Sin asignar') as tecnico, COUNT(*) as cantidad,
        SUM(CASE WHEN m.estado IN ('Resuelto','Cerrado','Finalizado') THEN 1 ELSE 0 END) as resueltos,
        SUM(CASE WHEN m.estado IN ('Pendiente','Asignado','En proceso','En espera de repuestos') THEN 1 ELSE 0 END) as activos
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN users u ON m.tecnico_id = u.id
      ${where}
      GROUP BY COALESCE(m.tecnico_id, 0), COALESCE(u.nombre, 'Sin asignar')
      ORDER BY cantidad DESC
    `).all(...params);

    const porMes = db.prepare(`
      SELECT strftime('%Y-%m', m.fecha_registro) as mes,
        COUNT(*) as total,
        SUM(CASE WHEN m.estado IN ('Resuelto','Cerrado','Finalizado') THEN 1 ELSE 0 END) as resueltos,
        SUM(CASE WHEN COALESCE(m.origen, 'admin') = 'novedad' THEN 1 ELSE 0 END) as novedades
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${where}
      GROUP BY mes
      ORDER BY mes ASC
      LIMIT 12
    `).all(...params);

    const detalleExport = db.prepare(`
      SELECT m.id, m.origen, m.tipo_mantenimiento, m.tipo_problema, m.prioridad, m.estado,
        p.nombre as establecimiento, m.descripcion, m.solucion_aplicada,
        ut.nombre as tecnico, ur.nombre as reportado_por,
        m.fecha_registro, m.fecha_programada, m.fecha_real_finalizacion
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN pdv p ON p.id = COALESCE(m.pdv_id, e.pdv_id)
      LEFT JOIN users ut ON m.tecnico_id = ut.id
      LEFT JOIN users ur ON m.user_id_registro = ur.id
      ${where}
      ORDER BY m.fecha_registro DESC
    `).all(...params);

    return NextResponse.json({
      resumen,
      porTipo,
      porPrioridad,
      porPdv,
      porTecnico,
      porMes,
      detalleExport,
    });
  } catch (error) {
    console.error('GET /api/mantenimientos/reportes error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
