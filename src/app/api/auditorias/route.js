import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission, hasActionPermission } from '@/lib/auth';
import { logAudit, buildChangeList, buildChangeSummary } from '@/lib/audit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function safeParseJson(str) {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
}

function formatLogRow(db, log, isArchived = false) {
  const numId = Number(log.id) || 0;
  const cambios = (log.datos_antes || log.datos_despues)
    ? buildChangeList(db, log.datos_antes, log.datos_despues)
    : [];
  const resumenCambios = buildChangeSummary(cambios, 6);
  return {
    ...log,
    rawId: numId,
    id: (isArchived ? 'ARC-' : 'LOG-') + String(numId).padStart(4, '0'),
    archivado: Boolean(isArchived || log.es_archivo),
    severidad: log.severidad || 'info',
    usuario: log.usuario ? String(log.usuario).replace(/\|/g, '').trim() : 'Sistema',
    datos_antes_obj: safeParseJson(log.datos_antes),
    datos_despues_obj: safeParseJson(log.datos_despues),
    cambios_detallados: cambios,
    resumen_cambios: resumenCambios
  };
}

function buildWhereClause(searchParams) {
  const clauses = ['1=1'];
  const params = [];

  const search = (searchParams.get('search') || '').trim();
  const accion = (searchParams.get('accion') || '').trim();
  const modulo = (searchParams.get('modulo') || '').trim();
  const usuario = (searchParams.get('usuario') || '').trim();
  const severidad = (searchParams.get('severidad') || '').trim();
  const fechaInicio = (searchParams.get('fecha_inicio') || '').trim();
  const fechaFin = (searchParams.get('fecha_fin') || '').trim();
  const quickFilter = (searchParams.get('quick_filter') || 'todos').trim();

  if (search) {
    const cleanNumeric = search.replace(/^(LOG-|ARC-)/i, '').replace(/^0+/, '');
    clauses.push(`(
      LOWER(usuario) LIKE LOWER(?)
      OR LOWER(descripcion) LIKE LOWER(?)
      OR LOWER(COALESCE(registro_afectado, '')) LIKE LOWER(?)
      OR LOWER(COALESCE(ip, '')) LIKE LOWER(?)
      OR LOWER(modulo) LIKE LOWER(?)
      OR LOWER(COALESCE(datos_antes, '')) LIKE LOWER(?)
      OR LOWER(COALESCE(datos_despues, '')) LIKE LOWER(?)
      OR (? != '' AND CAST(id AS TEXT) = ?)
    )`);
    const like = `%${search}%`;
    params.push(like, like, like, like, like, like, like, cleanNumeric, cleanNumeric);
  }

  if (accion) {
    clauses.push('accion = ?');
    params.push(accion);
  }
  if (modulo) {
    clauses.push('modulo = ?');
    params.push(modulo);
  }
  if (usuario) {
    clauses.push('usuario = ?');
    params.push(usuario);
  }
  if (severidad) {
    clauses.push("COALESCE(severidad, 'info') = ?");
    params.push(severidad);
  }

  if (quickFilter === 'hoy') {
    clauses.push("DATE(fecha) = DATE('now', 'localtime')");
  } else if (quickFilter === 'criticos') {
    clauses.push("(COALESCE(severidad, 'info') = 'critico' OR accion IN ('Eliminar', 'Rechazar', 'Login Fallido', 'DELETE USER', 'FORCE DELETE USER'))");
  } else if (quickFilter === 'sistemas') {
    clauses.push("(modulo IN ('Sistemas', 'Equipos', 'Actas de Entrega', 'Solicitudes', 'Roles y Permisos') OR registro_afectado LIKE 'ST-%' OR registro_afectado LIKE 'EQ-%' OR registro_afectado LIKE 'ACTA-%' OR registro_afectado LIKE 'TK-%' OR registro_afectado LIKE 'INC-%')");
  } else if (quickFilter === 'mantenimiento') {
    clauses.push("(modulo = 'Mantenimiento' OR registro_afectado LIKE 'MT-%')");
  } else if (quickFilter === 'compras') {
    clauses.push("(modulo = 'Órdenes de Compra' OR registro_afectado LIKE 'OC-%' OR registro_afectado LIKE 'PROV-%')");
  } else if (quickFilter === 'auth') {
    clauses.push("modulo = 'Autenticación'");
  } else if (quickFilter === 'cambios') {
    clauses.push('(datos_antes IS NOT NULL OR datos_despues IS NOT NULL)');
  }

  if (fechaInicio) {
    clauses.push('DATE(fecha) >= DATE(?)');
    params.push(fechaInicio);
  }
  if (fechaFin) {
    clauses.push('DATE(fecha) <= DATE(?)');
    params.push(fechaFin);
  }

  return { whereSql: clauses.join(' AND '), params };
}

function computeKpis(db) {
  const summary = db.prepare(`
    SELECT
      COUNT(*) as totalLogs,
      SUM(CASE WHEN DATE(fecha) = DATE('now', 'localtime') THEN 1 ELSE 0 END) as todayCount,
      SUM(CASE WHEN COALESCE(severidad, 'info') = 'critico' OR accion IN ('Eliminar', 'Login Fallido', 'DELETE USER', 'FORCE DELETE USER') THEN 1 ELSE 0 END) as criticalCount,
      SUM(CASE WHEN COALESCE(severidad, 'info') = 'advertencia' THEN 1 ELSE 0 END) as warningCount,
      COUNT(DISTINCT usuario) as activeUsers,
      MAX(id) as topId
    FROM audit_logs
  `).get();

  let archivedCount = 0;
  try {
    const arc = db.prepare('SELECT COUNT(*) as c FROM audit_logs_archive').get();
    archivedCount = arc?.c || 0;
  } catch {}

  const lastEvent = db.prepare('SELECT id, accion, modulo, usuario, fecha, severidad FROM audit_logs ORDER BY id DESC LIMIT 1').get() || null;

  return {
    totalLogs: summary?.totalLogs || 0,
    archivedCount,
    todayCount: summary?.todayCount || 0,
    criticalCount: summary?.criticalCount || 0,
    warningCount: summary?.warningCount || 0,
    activeUsers: summary?.activeUsers || 0,
    topId: summary?.topId || 0,
    lastEvent
  };
}

function computeAnalyticsAndAlerts(db) {
  // Actividad últimos 7 días
  const porDia7d = db.prepare(`
    SELECT
      DATE(fecha) as dia,
      COUNT(*) as total,
      SUM(CASE WHEN COALESCE(severidad, 'info') = 'critico' THEN 1 ELSE 0 END) as criticos
    FROM audit_logs
    WHERE DATE(fecha) >= DATE('now', 'localtime', '-6 days')
    GROUP BY DATE(fecha)
    ORDER BY dia ASC
  `).all();

  // Top módulos con más actividad
  const porModulo = db.prepare(`
    SELECT modulo, COUNT(*) as total,
           SUM(CASE WHEN COALESCE(severidad, 'info') = 'critico' THEN 1 ELSE 0 END) as criticos
    FROM audit_logs
    GROUP BY modulo
    ORDER BY total DESC
    LIMIT 8
  `).all();

  // Alertas de seguridad automáticas
  const alertas = [];

  // 1. IPs con múltiples intentos fallidos de login (últimas 24h + tabla login_attempts)
  try {
    const failedIps = db.prepare(`
      SELECT ip, COUNT(*) as intentos, MAX(fecha) as ultimo
      FROM audit_logs
      WHERE accion = 'Login Fallido'
        AND ip IS NOT NULL
        AND fecha >= datetime('now', 'localtime', '-24 hours')
      GROUP BY ip
      HAVING COUNT(*) >= 3
      ORDER BY intentos DESC
      LIMIT 5
    `).all();

    for (const row of failedIps) {
      alertas.push({
        tipo: 'fuerza_bruta',
        nivel: row.intentos >= 5 ? 'critico' : 'advertencia',
        titulo: `Múltiples accesos fallidos desde IP ${row.ip}`,
        detalle: `${row.intentos} intentos fallidos en las últimas 24h (último: ${row.ultimo})`,
        filtro_sugerido: row.ip
      });
    }

    const activeLockouts = db.prepare(`
      SELECT ip, email, COUNT(*) as intentos
      FROM login_attempts
      WHERE success = 0 AND created_at > datetime('now', 'localtime', '-15 minutes')
      GROUP BY ip
      HAVING COUNT(*) >= 4
    `).all();

    for (const lk of activeLockouts) {
      if (!failedIps.some(f => f.ip === lk.ip)) {
        alertas.push({
          tipo: 'rate_limit',
          nivel: 'critico',
          titulo: `IP ${lk.ip} bloqueada o al límite por intentos fallidos`,
          detalle: `${lk.intentos} intentos recientes hacia ${lk.email || 'cuenta'}`,
          filtro_sugerido: lk.ip
        });
      }
    }
  } catch {}

  // 2. Ráfagas de eliminaciones en las últimas 24h
  try {
    const massDeletes = db.prepare(`
      SELECT usuario, COUNT(*) as eliminaciones, MAX(fecha) as ultimo
      FROM audit_logs
      WHERE (accion LIKE '%Eliminar%' OR accion LIKE '%DELETE%')
        AND fecha >= datetime('now', 'localtime', '-24 hours')
      GROUP BY usuario
      HAVING COUNT(*) >= 3
      ORDER BY eliminaciones DESC
      LIMIT 5
    `).all();

    for (const md of massDeletes) {
      alertas.push({
        tipo: 'eliminacion_masiva',
        nivel: 'critico',
        titulo: `Actividad alta de eliminación por ${md.usuario}`,
        detalle: `${md.eliminaciones} eliminaciones registradas en las últimas 24 horas`,
        filtro_sugerido: md.usuario
      });
    }
  } catch {}

  // 3. Accesos fuera de horario habitual (23:00 - 05:30) en últimas 48h
  try {
    const oddLogins = db.prepare(`
      SELECT usuario, ip, fecha
      FROM audit_logs
      WHERE accion = 'Login'
        AND fecha >= datetime('now', 'localtime', '-48 hours')
        AND (CAST(strftime('%H', fecha) AS INTEGER) >= 23 OR CAST(strftime('%H', fecha) AS INTEGER) < 5)
      ORDER BY id DESC
      LIMIT 3
    `).all();

    for (const ol of oddLogins) {
      alertas.push({
        tipo: 'horario_inusual',
        nivel: 'advertencia',
        titulo: `Inicio de sesión en horario nocturno (${ol.usuario})`,
        detalle: `Acceso registrado el ${ol.fecha} desde IP ${ol.ip || 'N/A'}`,
        filtro_sugerido: ol.usuario
      });
    }
  } catch {}

  return { porDia7d, porModulo, alertasSeguridad: alertas };
}

export async function GET(request) {
  const user = getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
  }

  const db = getDb();
  const canRead = hasPermission(user, 'auditoria', db);
  if (!canRead) {
    return NextResponse.json({ success: false, error: 'No tienes permisos para consultar la bitácora' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const noCacheHeaders = {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    };

    // ── Modo 1: Línea de tiempo completa de un registro o usuario (incluye archivo histórico) ──
    const timelineRegistro = (searchParams.get('timeline_registro') || '').trim();
    const timelineUsuario = (searchParams.get('timeline_usuario') || '').trim();
    if (timelineRegistro || timelineUsuario) {
      const col = timelineRegistro ? 'registro_afectado' : 'usuario';
      const val = timelineRegistro || timelineUsuario;
      const rows = db.prepare(`
        SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, 0 as es_archivo
        FROM audit_logs
        WHERE LOWER(${col}) = LOWER(?)
        UNION ALL
        SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, 1 as es_archivo
        FROM audit_logs_archive
        WHERE LOWER(${col}) = LOWER(?)
        ORDER BY fecha DESC, id DESC
        LIMIT 250
      `).all(val, val);

      return NextResponse.json(
        {
          success: true,
          timeline: rows.map(r => formatLogRow(db, r, Boolean(r.es_archivo))),
          target: val,
          type: timelineRegistro ? 'registro' : 'usuario'
        },
        { headers: noCacheHeaders }
      );
    }

    // ── Modo 2: Polling incremental ultraligero (?since_id=XYZ) ──
    const sinceIdParam = searchParams.get('since_id');
    if (sinceIdParam !== null) {
      const sinceId = parseInt(sinceIdParam) || 0;
      const newRows = db.prepare(`
        SELECT * FROM audit_logs
        WHERE id > ?
        ORDER BY id DESC
        LIMIT 100
      `).all(sinceId);

      const hasNew = newRows.length > 0;
      return NextResponse.json(
        {
          success: true,
          incremental: true,
          hasNew,
          newLogs: newRows.map(r => formatLogRow(db, r, false)),
          kpis: hasNew ? computeKpis(db) : undefined,
          serverTime: new Date().toISOString()
        },
        { headers: noCacheHeaders }
      );
    }

    // ── Modo 3: Consulta paginada y filtrada en servidor ──
    const page = Math.max(1, parseInt(searchParams.get('page')) || 1);
    const perPage = Math.min(200, Math.max(5, parseInt(searchParams.get('per_page')) || 20));
    const includeArchived = searchParams.get('include_archived') === '1';

    const { whereSql, params } = buildWhereClause(searchParams);

    const sourceTable = includeArchived
      ? `(
          SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, usuario_id, 0 as es_archivo FROM audit_logs
          UNION ALL
          SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, usuario_id, 1 as es_archivo FROM audit_logs_archive
        )`
      : 'audit_logs';

    const countRow = db.prepare(`SELECT COUNT(*) as total FROM ${sourceTable} WHERE ${whereSql}`).get(...params);
    const totalFiltered = countRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / perPage));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * perPage;

    const logs = db.prepare(`
      SELECT * FROM ${sourceTable}
      WHERE ${whereSql}
      ORDER BY fecha DESC, id DESC
      LIMIT ? OFFSET ?
    `).all(...params, perPage, offset);

    const formattedLogs = logs.map(l => formatLogRow(db, l, Boolean(l.es_archivo)));

    // Facetas globales para selectores de filtro
    const actions = db.prepare('SELECT DISTINCT accion FROM audit_logs WHERE accion IS NOT NULL ORDER BY accion').all().map(r => r.accion);
    const modules = db.prepare('SELECT DISTINCT modulo FROM audit_logs WHERE modulo IS NOT NULL ORDER BY modulo').all().map(r => r.modulo);
    const users = db.prepare('SELECT DISTINCT usuario FROM audit_logs WHERE usuario IS NOT NULL ORDER BY usuario').all().map(r => String(r.usuario).replace(/\|/g, '').trim());

    const kpis = computeKpis(db);
    const analytics = computeAnalyticsAndAlerts(db);

    return NextResponse.json(
      {
        success: true,
        logs: formattedLogs,
        pagination: {
          page: safePage,
          perPage,
          totalFiltered,
          totalPages
        },
        kpis,
        facets: {
          actions,
          modules,
          users: [...new Set(users)].filter(Boolean)
        },
        analytics,
        isAdmin: parseInt(user.rol_id) === 1,
        permissions: {
          canExport: hasActionPermission(user, 'auditoria', 'exportar', db),
          canNovedadTi: hasActionPermission(user, 'auditoria', 'registrar_novedad_ti', db),
          canBackup: hasPermission(user, 'admin', db) || hasActionPermission(user, 'auditoria', 'backup_bd', db),
          canArchive: hasActionPermission(user, 'auditoria', 'archivar', db)
        },
        serverTime: new Date().toISOString()
      },
      { headers: noCacheHeaders }
    );
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    return NextResponse.json(
      { success: false, error: 'Error al obtener bitácora de auditoría' },
      { status: 500 }
    );
  }
}

/**
 * POST — Registrar entrada de auditoría o novedad operativa de Sistemas (identidad tomada de la sesión real)
 */
export async function POST(request) {
  const userObj = getUserFromRequest(request);
  if (!userObj) {
    return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const db = getDb();
    const body = await request.json();

    // Entrada manual de Bitácora Operativa de Sistemas / TI
    if (body.tipo_entrada === 'novedad_sistemas') {
      const hasModuleAudit = hasPermission(userObj, 'auditoria', db);
      const canCreateManual = hasModuleAudit
        ? hasActionPermission(userObj, 'auditoria', 'registrar_novedad_ti', db)
        : [1, 4, 9, 12, 16].includes(parseInt(userObj.rol_id));
      if (!canCreateManual) {
        return NextResponse.json({ success: false, error: 'No autorizado para registrar novedades técnicas' }, { status: 403 });
      }

      const { categoria, severidad, descripcion, registro_afectado, solucion_estado } = body;
      if (!descripcion || !String(descripcion).trim()) {
        return NextResponse.json({ success: false, error: 'La descripción de la novedad es obligatoria' }, { status: 400 });
      }

      const codeRef = (registro_afectado || '').trim() || `INC-${Date.now().toString().slice(-6)}`;
      const catLabel = categoria || 'Infraestructura / Soporte TI';

      logAudit({
        user: userObj,
        accion: 'Novedad TI',
        modulo: 'Sistemas',
        severidad: ['info', 'advertencia', 'critico'].includes(severidad) ? severidad : 'info',
        descripcion: `[${catLabel}] ${String(descripcion).trim()}`,
        registro_afectado: codeRef,
        datos_despues: {
          categoria: catLabel,
          estado_incidente: solucion_estado || 'Registrado',
          detalle: String(descripcion).trim(),
          registrado_manualmente: true
        },
        request
      });

      return NextResponse.json({
        success: true,
        registro_afectado: codeRef,
        message: `Novedad técnica registrada en bitácora (${codeRef})`
      });
    }

    // Registro estándar autenticado (nunca confía en usuario/rol/IP del cliente)
    const { accion, modulo, descripcion, registro_afectado = null, severidad = null, datos_antes = null, datos_despues = null } = body;
    if (!accion || !modulo || !descripcion) {
      return NextResponse.json(
        { success: false, error: 'Faltan campos obligatorios (accion, modulo, descripcion)' },
        { status: 400 }
      );
    }

    logAudit({
      user: userObj,
      accion,
      modulo,
      descripcion,
      registro_afectado,
      severidad,
      datos_antes,
      datos_despues,
      request
    });

    return NextResponse.json({
      success: true,
      message: 'Evento registrado exitosamente'
    });
  } catch (error) {
    console.error('Error inserting audit log:', error);
    return NextResponse.json(
      { success: false, error: 'Error al registrar auditoría' },
      { status: 500 }
    );
  }
}

/**
 * PUT — Archivar registros históricos antiguos en audit_logs_archive (Solo Administrador)
 */
export async function PUT(request) {
  const user = getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
  }

  try {
    const db = getDb();
    if (!hasActionPermission(user, 'auditoria', 'archivar', db)) {
      return NextResponse.json({ success: false, error: 'Tu cargo no tiene permiso para archivar registros históricos de la bitácora' }, { status: 403 });
    }
    const body = await request.json();
    const olderThanDays = Math.max(30, parseInt(body.older_than_days) || 180);
    const modifier = `-${olderThanDays} days`;

    const countToArchive = db.prepare(`
      SELECT COUNT(*) as total FROM audit_logs
      WHERE fecha < datetime('now', 'localtime', ?)
    `).get(modifier)?.total || 0;

    if (countToArchive === 0) {
      return NextResponse.json({
        success: true,
        archived: 0,
        message: `No hay registros con más de ${olderThanDays} días de antigüedad para archivar.`
      });
    }

    const archiveTx = db.transaction(() => {
      db.prepare(`
        INSERT OR REPLACE INTO audit_logs_archive (
          id, usuario, rol, accion, modulo, descripcion,
          registro_afectado, ip, dispositivo, fecha,
          severidad, datos_antes, datos_despues, usuario_id, archivado_en
        )
        SELECT
          id, usuario, rol, accion, modulo, descripcion,
          registro_afectado, ip, dispositivo, fecha,
          severidad, datos_antes, datos_despues, usuario_id, datetime('now', 'localtime')
        FROM audit_logs
        WHERE fecha < datetime('now', 'localtime', ?)
      `).run(modifier);

      db.prepare(`
        DELETE FROM audit_logs
        WHERE fecha < datetime('now', 'localtime', ?)
      `).run(modifier);
    });
    archiveTx();

    logAudit({
      user,
      accion: 'Archivar',
      modulo: 'Administración',
      severidad: 'advertencia',
      descripcion: `Archivó ${countToArchive} registro(s) de auditoría con antigüedad mayor a ${olderThanDays} días`,
      registro_afectado: 'ARC-LOTE',
      datos_despues: { archivados: countToArchive, antiguedad_dias: olderThanDays },
      request
    });

    return NextResponse.json({
      success: true,
      archived: countToArchive,
      message: `Se archivaron ${countToArchive} registros en el repositorio histórico (siguen disponibles marcando "Incluir archivo histórico").`
    });
  } catch (error) {
    console.error('Error archiving audit logs:', error);
    return NextResponse.json({ success: false, error: 'Error al archivar bitácora' }, { status: 500 });
  }
}
