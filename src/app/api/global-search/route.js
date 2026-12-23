import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission } from '@/lib/auth';
import { prefijosPermitidos } from '@/lib/mantenimientoScope';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const db = getDb();
    const rolInt = parseInt(user.rol_id);
    const like = `%${q}%`;
    const results = [];

    // 1. Tickets de Sistemas y Mantenimiento (ST- / MT-)
    const allowedPrefs = prefijosPermitidos(user, db);
    if (allowedPrefs.length > 0) {
      const tickets = db.prepare(`
        SELECT m.id, m.prefijo, m.tipo_mantenimiento, m.estado, m.prioridad, m.descripcion,
               p.nombre as pdv_nombre
        FROM mantenimientos m
        LEFT JOIN pdv p ON m.pdv_id = p.id
        WHERE m.prefijo IN (${allowedPrefs.map(() => '?').join(',')})
          AND (LOWER(m.id) LIKE LOWER(?) OR LOWER(m.descripcion) LIKE LOWER(?) OR LOWER(COALESCE(p.nombre, '')) LIKE LOWER(?))
        ORDER BY m.fecha_registro DESC
        LIMIT 6
      `).all(...allowedPrefs, like, like, like);

      for (const t of tickets) {
        results.push({
          id: `tk-${t.id}`,
          category: t.prefijo === 'ST' ? 'Sistemas (ST)' : 'Mantenimiento (MT)',
          icon: t.prefijo === 'ST' ? '💻' : '🛠️',
          code: t.id,
          title: (t.descripcion || '').slice(0, 75),
          subtitle: `${t.pdv_nombre || 'General'} · Prioridad ${t.prioridad || 'Media'}`,
          badge: t.estado,
          link: t.prefijo === 'ST' ? `/sistemas?openTicket=${encodeURIComponent(t.id)}` : `/mantenimiento?openTicket=${encodeURIComponent(t.id)}`
        });
      }
    }

    // 2. Equipos / Activos Fijos (EQ- / Serie / Sticker)
    if (hasPermission(user, 'equipos', db)) {
      const equipos = db.prepare(`
        SELECT e.id, e.nombre, e.marca, e.modelo, e.serie, p.nombre as pdv_nombre
        FROM equipos e
        LEFT JOIN pdv p ON e.pdv_id = p.id
        WHERE e.activo = 1
          AND (
            LOWER(e.id) LIKE LOWER(?)
            OR LOWER(e.nombre) LIKE LOWER(?)
            OR LOWER(COALESCE(e.serie, '')) LIKE LOWER(?)
            OR LOWER(COALESCE(json_extract(e.datos_tecnicos, '$.sticker'), '')) LIKE LOWER(?)
          )
        LIMIT 6
      `).all(like, like, like, like);

      for (const eq of equipos) {
        results.push({
          id: `eq-${eq.id}`,
          category: 'Equipos',
          icon: '📷',
          code: eq.id,
          title: eq.nombre,
          subtitle: `${eq.pdv_nombre || 'PDV'} · ${[eq.marca, eq.modelo, eq.serie].filter(Boolean).join(' / ')}`,
          badge: 'Hoja de Vida',
          link: `/equipos?id=${encodeURIComponent(eq.id)}`
        });
      }
    }

    // 3. Solicitudes de Soporte (TK-000XX)
    if (hasPermission(user, 'solicitudes', db)) {
      const cleanTk = q.replace(/^TK-0*/i, '');
      let solSql = `
        SELECT s.id, s.titulo, s.estado, s.urgencia, s.mantenimiento_id, p.nombre as pdv_nombre, a.nombre as area_nombre
        FROM solicitudes_visita s
        JOIN pdv p ON s.pdv_id = p.id
        JOIN areas a ON s.area_id = a.id
        WHERE (LOWER(s.titulo) LIKE LOWER(?) OR LOWER(s.descripcion) LIKE LOWER(?) OR LOWER(p.nombre) LIKE LOWER(?) OR CAST(s.id AS TEXT) = ?)
      `;
      const solParams = [like, like, like, cleanTk];
      if (rolInt === 17) {
        const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
        solSql += ' AND s.pdv_id = ?';
        solParams.push(dbUser?.pdv_id || -1);
      }
      solSql += ' ORDER BY s.fecha_solicitud DESC LIMIT 5';

      const solicitudes = db.prepare(solSql).all(...solParams);
      for (const s of solicitudes) {
        const tkCode = 'TK-' + String(s.id).padStart(5, '0');
        results.push({
          id: `sol-${s.id}`,
          category: 'Solicitudes',
          icon: '📨',
          code: tkCode,
          title: s.titulo,
          subtitle: `${s.pdv_nombre} · ${s.area_nombre}${s.mantenimiento_id ? ` → ${s.mantenimiento_id}` : ''}`,
          badge: s.estado,
          link: '/solicitudes'
        });
      }
    }

    // 4. Puntos de Venta (PDV)
    if (rolInt !== 17) {
      const pdvs = db.prepare(`
        SELECT p.id, p.nombre, c.nombre as ciudad_nombre, e.nombre as estado_nombre
        FROM pdv p
        JOIN ciudades c ON p.ciudad_id = c.id
        LEFT JOIN estados_pdv e ON p.estado_id = e.id
        WHERE p.activo = 1 AND (LOWER(p.nombre) LIKE LOWER(?) OR LOWER(c.nombre) LIKE LOWER(?))
        LIMIT 5
      `).all(like, like);

      for (const p of pdvs) {
        results.push({
          id: `pdv-${p.id}`,
          category: 'Puntos de Venta',
          icon: '📍',
          code: `PDV-${p.id}`,
          title: p.nombre,
          subtitle: p.ciudad_nombre,
          badge: p.estado_nombre || 'Operando',
          link: hasPermission(user, 'territorial', db) ? '/territorial' : '/calendario'
        });
      }
    }

    // 5. Usuarios (solo Admin / Jefaturas)
    if (rolInt === 1 || hasPermission(user, 'admin', db)) {
      const usuarios = db.prepare(`
        SELECT u.id, u.nombre, u.email, r.nombre as rol_nombre
        FROM users u
        LEFT JOIN roles r ON u.rol_id = r.id
        WHERE (u.deleted IS NULL OR u.deleted = 0)
          AND (LOWER(u.nombre) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?))
        LIMIT 5
      `).all(like, like);

      for (const u of usuarios) {
        results.push({
          id: `usr-${u.id}`,
          category: 'Usuarios',
          icon: '👤',
          code: `USR-${u.id}`,
          title: String(u.nombre || '').replace(/\|/g, '').trim(),
          subtitle: `${u.email} · ${u.rol_nombre || 'Usuario'}`,
          badge: 'Cuenta',
          link: '/admin?tab=usuarios'
        });
      }
    }

    // 6. Órdenes de Compra y Proveedores (CP-F-CWB-01)
    if (hasPermission(user, 'ordenes_compra', db)) {
      const digitsOnly = q.replace(/^oc[\s-]*/i, '').replace(/^0+/, '');
      const ocs = db.prepare(`
        SELECT o.id, o.numero_oc, o.proveedor_nombre, o.total, o.moneda, o.fecha_pedido, o.estado
        FROM ordenes_compra o
        LEFT JOIN proveedores_oc p ON o.proveedor_id = p.id
        WHERE o.numero_oc LIKE ? OR o.numero_oc LIKE ? OR o.hoja_origen LIKE ?
           OR o.proveedor_nombre LIKE ? OR o.proveedor_nit LIKE ? OR p.alias_busqueda LIKE ?
           OR o.cotizacion_no LIKE ?
        ORDER BY o.id DESC
        LIMIT 6
      `).all(like, digitsOnly ? `%${digitsOnly}%` : like, like, like, like, like, like);

      for (const o of ocs) {
        results.push({
          id: `oc-${o.id}`,
          category: 'Órdenes de Compra',
          icon: '🧾',
          code: o.numero_oc,
          title: o.proveedor_nombre,
          subtitle: `${o.fecha_pedido || ''} · Total: $${Number(o.total || 0).toLocaleString('es-CO')}`,
          badge: o.estado === 'aprobada' ? 'Hecha' : o.estado,
          link: '/ordenes-compra',
        });
      }
    }

    return NextResponse.json({ results });
  } catch (error) {
    console.error('Global search error:', error);
    return NextResponse.json({ error: 'Error en búsqueda global' }, { status: 500 });
  }
}
