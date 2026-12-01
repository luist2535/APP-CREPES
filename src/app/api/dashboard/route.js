import { NextResponse } from 'next/server';

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();

    // Conteos por estado
    const totalPdv = db.prepare('SELECT COUNT(*) as count FROM pdv WHERE activo = 1').get().count;
    const pdvPorEstado = db.prepare(`
      SELECT e.nombre, e.color, COUNT(p.id) as count 
      FROM pdv p 
      JOIN estados_pdv e ON p.estado_id = e.id 
      WHERE p.activo = 1 
      GROUP BY e.id
    `).all();

    // Conteos por ciudad
    const pdvPorCiudad = db.prepare(`
      SELECT c.nombre as ciudad, COUNT(p.id) as total,
        SUM(CASE WHEN e.color = 'green' THEN 1 ELSE 0 END) as activos,
        SUM(CASE WHEN e.color = 'yellow' THEN 1 ELSE 0 END) as advertencia,
        SUM(CASE WHEN e.color = 'red' THEN 1 ELSE 0 END) as criticos
      FROM pdv p
      JOIN ciudades c ON p.ciudad_id = c.id
      JOIN estados_pdv e ON p.estado_id = e.id
      WHERE p.activo = 1
      GROUP BY c.id
    `).all();

    // Visitas del mes
    const inicioMes = new Date();
    inicioMes.setDate(1);
    const visitasMes = db.prepare(`
      SELECT COUNT(*) as count FROM visitas WHERE fecha >= ?
    `).get(inicioMes.toISOString().split('T')[0]).count;

    // Visitas por área
    const visitasPorArea = db.prepare(`
      SELECT a.nombre as area, COUNT(v.id) as count
      FROM visitas v
      JOIN areas a ON v.area_id = a.id
      GROUP BY a.id
    `).all();

    // Bloqueos activos
    const bloqueosActivos = db.prepare(`
      SELECT COUNT(*) as count FROM bloqueos_horario WHERE activo = 1 AND fecha >= date('now')
    `).get().count;

    // Visitas pendientes
    const visitasPendientes = db.prepare(`
      SELECT COUNT(*) as count FROM visitas WHERE estado = 'pendiente'
    `).get().count;

    // Agenda de hoy (filtrada por PDV y ocultando visitas sorpresa de Calidad para rol 17)
    const localToday = new Date().toLocaleDateString('sv-SE');
    const rolInt = parseInt(user.rol_id);
    let agendaQuery = `
      SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre,
             a.nombre as area_nombre, a.color as area_color
      FROM eventos_calendario e
      JOIN pdv p ON e.pdv_id = p.id
      JOIN ciudades c ON p.ciudad_id = c.id
      LEFT JOIN areas a ON e.area_id = a.id
      WHERE e.estado != 'cancelado' AND e.fecha = ?
    `;
    const agendaParams = [localToday];
    if (rolInt === 17) {
      const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
      const activePdvId = dbUser ? dbUser.pdv_id : -1;
      agendaQuery += ' AND e.pdv_id = ? AND (e.area_id IS NULL OR e.area_id != 4)';
      agendaParams.push(activePdvId);
    }
    agendaQuery += ' ORDER BY e.hora_inicio ASC';
    const agendaHoy = db.prepare(agendaQuery).all(...agendaParams);

    // Últimas actividades
    const ultimasActividades = db.prepare(`
      SELECT h.*, u.nombre as usuario, p.nombre as pdv_nombre, 
             en.nombre as estado_nombre, en.color as estado_color
      FROM historial_estados h
      JOIN users u ON h.user_id = u.id
      JOIN pdv p ON h.pdv_id = p.id
      JOIN estados_pdv en ON h.estado_nuevo_id = en.id
      ORDER BY h.created_at DESC LIMIT 10
    `).all();

    // ── Tendencias de operación históricas (7, 14 y 30 días) ──
    const DIAS_MAP = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const MESES_MAP = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const DIAS_COMPLETO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

    // Visitas reales agrupadas por fecha en los últimos 35 días
    const visitasPorFecha = {};
    try {
      const vRows = db.prepare(`
        SELECT date(fecha) as f, COUNT(*) as c
        FROM visitas
        WHERE fecha >= date('now', '-35 days')
        GROUP BY date(fecha)
      `).all();
      vRows.forEach(r => { visitasPorFecha[r.f] = r.c; });
    } catch (e) {}

    // Eventos completados en agenda
    try {
      const evRows = db.prepare(`
        SELECT date(fecha) as f, COUNT(*) as c
        FROM eventos_calendario
        WHERE fecha >= date('now', '-35 days') AND estado = 'completado'
        GROUP BY date(fecha)
      `).all();
      evRows.forEach(r => { visitasPorFecha[r.f] = (visitasPorFecha[r.f] || 0) + r.c; });
    } catch (e) {}

    // Historial de cambios de estado registrados
    const cambiosPorFecha = {};
    try {
      const chRows = db.prepare(`
        SELECT date(h.fecha) as f, e.color, COUNT(*) as c
        FROM historial_estados h
        JOIN estados_pdv e ON h.estado_nuevo_id = e.id
        WHERE h.fecha >= date('now', '-35 days')
        GROUP BY date(h.fecha), e.color
      `).all();
      chRows.forEach(r => {
        if (!cambiosPorFecha[r.f]) cambiosPorFecha[r.f] = {};
        cambiosPorFecha[r.f][r.color] = r.c;
      });
    } catch (e) {}

    const countGreen = pdvPorEstado.filter(e => e.color === 'green').reduce((s, i) => s + i.count, 0) || 0;
    const countYellow = pdvPorEstado.filter(e => e.color === 'yellow').reduce((s, i) => s + i.count, 0) || 0;
    const countRed = pdvPorEstado.filter(e => e.color === 'red').reduce((s, i) => s + i.count, 0) || 0;

    const serie30 = [];
    const now = new Date();

    for (let i = 29; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const iso = d.toLocaleDateString('sv-SE');
      const isHoy = i === 0;

      const diaCorto = isHoy ? 'Hoy' : DIAS_MAP[d.getDay()];
      const diaCompleto = isHoy ? 'Hoy' : DIAS_COMPLETO[d.getDay()];
      const fechaCorta = `${d.getDate()} ${MESES_MAP[d.getMonth()]}`;

      let operandoVal = countGreen;
      let alertasVal = countYellow;
      let fueraVal = countRed;
      const visitasVal = visitasPorFecha[iso] || 0;

      if (!isHoy && cambiosPorFecha[iso]) {
        if (cambiosPorFecha[iso].green !== undefined) operandoVal = cambiosPorFecha[iso].green;
        if (cambiosPorFecha[iso].yellow !== undefined) alertasVal = cambiosPorFecha[iso].yellow;
        if (cambiosPorFecha[iso].red !== undefined) fueraVal = cambiosPorFecha[iso].red;
      }

      serie30.push({
        fecha: iso,
        dia: diaCorto,
        diaCompleto: `${diaCompleto}, ${d.getDate()} de ${MESES_MAP[d.getMonth()]}`,
        fechaCorta,
        operando: operandoVal,
        alertas: alertasVal,
        fuera: fueraVal,
        visitas: visitasVal,
      });
    }

    const tendencias = {
      '7 días': serie30.slice(-7),
      '14 días': serie30.slice(-14),
      '30 días': serie30,
    };

    // ── Resumen Técnico en Vivo: Sistemas (ST), Mantenimiento (MT), Solicitudes (TK) y Equipos ──
    let pulsoTecnico = null;
    try {
      let pdvScope = null;
      if (rolInt === 17) {
        const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
        pdvScope = dbUser?.pdv_id || -1;
      }

      const mantWhere = pdvScope ? 'WHERE pdv_id = ?' : '';
      const mantParams = pdvScope ? [pdvScope] : [];

      const mtStats = db.prepare(`
        SELECT
          SUM(CASE WHEN prefijo = 'ST' AND estado NOT IN ('Finalizado', 'Cancelado') THEN 1 ELSE 0 END) as st_abiertos,
          SUM(CASE WHEN prefijo = 'ST' AND prioridad IN ('Alta', 'Crítica') AND estado NOT IN ('Finalizado', 'Cancelado') THEN 1 ELSE 0 END) as st_criticos,
          SUM(CASE WHEN prefijo = 'MT' AND estado NOT IN ('Finalizado', 'Cancelado') THEN 1 ELSE 0 END) as mt_abiertos,
          SUM(CASE WHEN estado = 'Por Aprobar' THEN 1 ELSE 0 END) as por_aprobar,
          SUM(CASE WHEN estado = 'En proceso' THEN 1 ELSE 0 END) as en_proceso
        FROM mantenimientos
        ${mantWhere}
      `).get(...mantParams);

      const solWhere = pdvScope ? "WHERE estado = 'pendiente' AND pdv_id = ?" : "WHERE estado = 'pendiente'";
      const solStats = db.prepare(`
        SELECT
          COUNT(*) as pendientes,
          SUM(CASE WHEN urgencia = 'urgente' THEN 1 ELSE 0 END) as urgentes
        FROM solicitudes_visita
        ${solWhere}
      `).get(...mantParams);

      const eqWhere = pdvScope
        ? "WHERE activo = 1 AND pdv_id = ? AND proximo_mantenimiento IS NOT NULL"
        : "WHERE activo = 1 AND proximo_mantenimiento IS NOT NULL";
      const eqStats = db.prepare(`
        SELECT
          SUM(CASE WHEN DATE(proximo_mantenimiento) < DATE('now', 'localtime') THEN 1 ELSE 0 END) as vencidos,
          SUM(CASE WHEN DATE(proximo_mantenimiento) BETWEEN DATE('now', 'localtime') AND DATE('now', 'localtime', '+7 days') THEN 1 ELSE 0 END) as proximos_7d
        FROM equipos
        ${eqWhere}
      `).get(...mantParams);

      pulsoTecnico = {
        stAbiertos: mtStats?.st_abiertos || 0,
        stCriticos: mtStats?.st_criticos || 0,
        mtAbiertos: mtStats?.mt_abiertos || 0,
        porAprobar: mtStats?.por_aprobar || 0,
        enProceso: mtStats?.en_proceso || 0,
        solicitudesPendientes: solStats?.pendientes || 0,
        solicitudesUrgentes: solStats?.urgentes || 0,
        equiposVencidos: eqStats?.vencidos || 0,
        equiposProximos7d: eqStats?.proximos_7d || 0,
      };
    } catch (e) {
      console.warn('Error computing pulsoTecnico:', e.message);
    }

    return NextResponse.json({
      totalPdv,
      pdvPorEstado,
      pdvPorCiudad,
      visitasMes,
      visitasPorArea,
      bloqueosActivos,
      ultimasActividades,
      visitasPendientes,
      agendaHoy,
      tendencias,
      pulsoTecnico
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
