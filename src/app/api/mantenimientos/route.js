import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission, hasActionPermission, getUserAssignedCityId } from '@/lib/auth';
import fs from 'fs';
import path from 'path';

const ROLES_JEFE = [1, 4, 9]; // Admin, Jefe/Supervisor Mantenimiento, Jefe Sistemas

function getBogotaNow() {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map = {};
  for (const p of dateParts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  const date = `${map.year}-${map.month}-${map.day}`;
  const dateTime = `${date} ${hour}:${map.minute}:${map.second}`;
  return { date, dateTime };
}

function calcularPrefijo(area_registro) {
  const areaSistemas = ['sistemas', 'system', 'it', 'tecnologia', 'tecnología'];
  return areaSistemas.includes((area_registro || '').toLowerCase().trim()) ? 'ST' : 'MT';
}

function generarId(db, prefijo) {
  const row = db.prepare('SELECT ultimo_numero FROM mantenimientos_correlativos WHERE prefijo = ?').get(prefijo);
  const siguiente = (row ? row.ultimo_numero : 1000) + 1;
  db.prepare('INSERT OR REPLACE INTO mantenimientos_correlativos (prefijo, ultimo_numero) VALUES (?, ?)').run(prefijo, siguiente);
  return `${prefijo}-${siguiente}`;
}

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'mantenimiento', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder al módulo de Mantenimiento' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const estado = searchParams.get('estado');
    const origen = searchParams.get('origen');
    const prefijo = searchParams.get('prefijo');
    const tipo = searchParams.get('tipo');
    const pdv_id = searchParams.get('pdv_id');
    const tecnico_id = searchParams.get('tecnico_id');
    const prioridad = searchParams.get('prioridad');
    const equipo_id = searchParams.get('equipo_id');
    const fecha_desde = searchParams.get('fecha_desde');
    const fecha_hasta = searchParams.get('fecha_hasta');
    const search = searchParams.get('search');
    const isExport = searchParams.get('export') === 'true';
    const vencidos = searchParams.get('vencidos') === 'true';
    const misTickets = searchParams.get('mis_tickets') === 'true';

    const { date: bogotaToday } = getBogotaNow();
    const rolInt = parseInt(user.rol_id || 0);
    const esAdmin =
      ROLES_JEFE.includes(rolInt) ||
      hasActionPermission(user, 'mantenimiento', 'gestionar_tablero', db) ||
      hasActionPermission(user, 'mantenimiento', 'asignar_tickets', db);

    let baseWhere = 'WHERE 1=1';
    const baseParams = [];

    const assignedCityId = getUserAssignedCityId(user, db);
    if (assignedCityId && rolInt !== 1 && !Boolean(user.permisos_adicionales?.['mantenimiento.gestionar_tablero']?.permitido)) {
      baseWhere += ' AND (p.ciudad_id = ? OR p.ciudad_id IS NULL)';
      baseParams.push(assignedCityId);
    }

    if (!esAdmin) {
      baseWhere += ' AND (m.tecnico_id = ? OR m.user_id_registro = ?)';
      baseParams.push(user.id, user.id);
    }

    if (misTickets) {
      baseWhere += ' AND (m.tecnico_id = ? OR m.user_id_registro = ?)';
      baseParams.push(user.id, user.id);
    }

    let filterWhere = baseWhere;
    const filterParams = [...baseParams];

    if (estado) {
      if (estado === 'Resuelto') {
        filterWhere += " AND m.estado IN ('Resuelto', 'Finalizado', 'Por Aprobar')";
      } else if (estado === 'Cerrado') {
        filterWhere += " AND m.estado IN ('Cerrado', 'Cancelado')";
      } else {
        filterWhere += ' AND m.estado = ?';
        filterParams.push(estado);
      }
    }
    if (origen) {
      filterWhere += " AND COALESCE(m.origen, 'admin') = ?";
      filterParams.push(origen);
    }
    if (prefijo) { filterWhere += ' AND m.prefijo = ?'; filterParams.push(prefijo); }
    if (tipo) { filterWhere += ' AND m.tipo_mantenimiento = ?'; filterParams.push(tipo); }
    if (pdv_id) { filterWhere += ' AND COALESCE(m.pdv_id, e.pdv_id) = ?'; filterParams.push(parseInt(pdv_id, 10)); }
    if (tecnico_id) { filterWhere += ' AND m.tecnico_id = ?'; filterParams.push(parseInt(tecnico_id, 10)); }
    if (prioridad) { filterWhere += ' AND m.prioridad = ?'; filterParams.push(prioridad); }
    if (equipo_id) { filterWhere += ' AND m.equipo_id = ?'; filterParams.push(equipo_id); }
    if (fecha_desde) { filterWhere += ' AND DATE(m.fecha_registro) >= ?'; filterParams.push(fecha_desde); }
    if (fecha_hasta) { filterWhere += ' AND DATE(m.fecha_registro) <= ?'; filterParams.push(fecha_hasta); }
    if (vencidos) {
      filterWhere += " AND m.fecha_programada IS NOT NULL AND m.fecha_programada < ? AND m.estado NOT IN ('Resuelto','Cerrado','Finalizado','Cancelado')";
      filterParams.push(bogotaToday);
    }
    if (search) {
      filterWhere += ' AND (m.id LIKE ? OR m.descripcion LIKE ? OR COALESCE(p.nombre, "") LIKE ? OR COALESCE(m.tipo_problema, "") LIKE ?)';
      const s = `%${search.trim()}%`;
      filterParams.push(s, s, s, s);
    }

    const selectFrom = `
      FROM mantenimientos m
      LEFT JOIN users ur ON m.user_id_registro = ur.id
      LEFT JOIN users ua ON m.responsable_asignacion_id = ua.id
      LEFT JOIN users ut ON m.tecnico_id = ut.id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN pdv p ON p.id = COALESCE(m.pdv_id, e.pdv_id, ur.pdv_id)
      LEFT JOIN ciudades c ON p.ciudad_id = c.id
      LEFT JOIN categorias_visita cat ON m.categoria_id = cat.id
    `;

    const query = `
      SELECT m.*,
        ur.nombre as usuario_registro_nombre,
        ua.nombre as responsable_asignacion_nombre,
        ut.nombre as tecnico_nombre,
        e.nombre as equipo_nombre, e.pdv_id as equipo_pdv_id,
        p.id as establecimiento_id, p.nombre as pdv_nombre, c.nombre as ciudad_nombre,
        cat.nombre as categoria_nombre
      ${selectFrom}
      ${filterWhere}
      ORDER BY m.fecha_registro DESC
      ${isExport ? '' : 'LIMIT 500'}
    `;

    const mantenimientos = db.prepare(query).all(...filterParams);

    const stats = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN m.estado = 'Pendiente' THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN m.estado = 'Asignado' THEN 1 ELSE 0 END) as asignados,
        SUM(CASE WHEN m.estado = 'En proceso' THEN 1 ELSE 0 END) as en_proceso,
        SUM(CASE WHEN m.estado = 'En espera de repuestos' THEN 1 ELSE 0 END) as en_espera_repuestos,
        SUM(CASE WHEN m.estado IN ('Resuelto', 'Finalizado', 'Por Aprobar') THEN 1 ELSE 0 END) as resueltos,
        SUM(CASE WHEN m.estado IN ('Cerrado', 'Cancelado') THEN 1 ELSE 0 END) as cerrados,
        SUM(CASE WHEN COALESCE(m.origen, 'admin') = 'novedad' AND m.tecnico_id IS NULL AND m.estado = 'Pendiente' THEN 1 ELSE 0 END) as novedades_sin_asignar,
        SUM(CASE WHEN m.fecha_programada IS NOT NULL AND m.fecha_programada < ? AND m.estado NOT IN ('Resuelto','Cerrado','Finalizado','Cancelado') THEN 1 ELSE 0 END) as vencidos
      ${selectFrom}
      ${baseWhere}
    `).get(bogotaToday, ...baseParams);

    const novedadesSinAsignar = esAdmin
      ? db.prepare(`
          SELECT m.*, ur.nombre as usuario_registro_nombre, p.nombre as pdv_nombre, c.nombre as ciudad_nombre
          ${selectFrom}
          WHERE COALESCE(m.origen, 'admin') = 'novedad' AND m.tecnico_id IS NULL AND m.estado = 'Pendiente'
          ORDER BY m.fecha_registro DESC
          LIMIT 25
        `).all()
      : [];

    const actividadReciente = db.prepare(`
      SELECT h.*, u.nombre as user_nombre, m.descripcion as ticket_descripcion, p.nombre as pdv_nombre
      FROM historial_mantenimientos h
      LEFT JOIN users u ON h.user_id = u.id
      LEFT JOIN mantenimientos m ON h.mantenimiento_id = m.id
      LEFT JOIN pdv p ON p.id = m.pdv_id
      ${esAdmin ? '' : 'WHERE (m.tecnico_id = ? OR m.user_id_registro = ?)'}
      ORDER BY h.created_at DESC, h.id DESC
      LIMIT 15
    `).all(...(esAdmin ? [] : [user.id, user.id]));

    const distribucionPdv = esAdmin
      ? db.prepare(`
          SELECT p.id as pdv_id, COALESCE(p.nombre, 'Sin establecimiento') as pdv_nombre,
            COUNT(*) as total,
            SUM(CASE WHEN m.estado NOT IN ('Resuelto','Cerrado','Finalizado','Cancelado') THEN 1 ELSE 0 END) as abiertos
          FROM mantenimientos m
          LEFT JOIN equipos e ON m.equipo_id = e.id
          LEFT JOIN pdv p ON p.id = COALESCE(m.pdv_id, e.pdv_id)
          GROUP BY COALESCE(p.id, 0), COALESCE(p.nombre, 'Sin establecimiento')
          ORDER BY total DESC
          LIMIT 10
        `).all()
      : [];

    // Técnicos registrados con carga de trabajo real
    const tecnicos = db.prepare(`
      SELECT u.id, u.nombre, u.email, u.rol_id, r.nombre as rol_nombre,
        COUNT(m.id) as total_asignados,
        SUM(CASE WHEN m.estado IN ('Pendiente', 'Asignado') THEN 1 ELSE 0 END) as pendientes,
        SUM(CASE WHEN m.estado = 'En proceso' THEN 1 ELSE 0 END) as en_proceso,
        SUM(CASE WHEN m.estado = 'En espera de repuestos' THEN 1 ELSE 0 END) as en_espera_repuestos,
        SUM(CASE WHEN m.estado IN ('Resuelto', 'Finalizado', 'Por Aprobar', 'Cerrado') THEN 1 ELSE 0 END) as resueltos
      FROM users u
      JOIN roles r ON u.rol_id = r.id
      LEFT JOIN mantenimientos m ON m.tecnico_id = u.id AND m.estado != 'Cancelado'
      WHERE u.activo = 1 AND u.rol_id IN (1, 4, 9, 12, 16)
      GROUP BY u.id
      ORDER BY u.rol_id DESC, u.nombre ASC
    `).all();

    const pdvs = db.prepare(`
      SELECT p.id, p.nombre, c.nombre as ciudad_nombre
      FROM pdv p
      LEFT JOIN ciudades c ON p.ciudad_id = c.id
      WHERE p.activo = 1
      ORDER BY p.nombre ASC
    `).all();

    const tecnicosMT = tecnicos.filter((t) => [1, 4, 12].includes(parseInt(t.rol_id)));
    const tecnicosST = tecnicos.filter((t) => [1, 9, 16].includes(parseInt(t.rol_id)));

    const categorias = db.prepare(`
      SELECT c.*, p.nombre as padre_nombre
      FROM categorias_visita c
      LEFT JOIN categorias_visita p ON c.padre_id = p.id
      WHERE c.activa = 1
      ORDER BY c.area_id, c.padre_id NULLS FIRST, c.nombre
    `).all();

    if (misTickets) {
      const asignados = mantenimientos.filter((m) => m.tecnico_id === user.id);
      const reportados = mantenimientos.filter((m) => m.user_id_registro === user.id && m.tecnico_id !== user.id);
      return NextResponse.json({
        asignados,
        reportados,
        stats,
        tecnicos,
        tecnicosMT,
        tecnicosST,
        pdvs,
        categorias,
      });
    }

    return NextResponse.json({
      mantenimientos,
      stats,
      novedadesSinAsignar,
      actividadReciente,
      distribucionPdv,
      tecnicos,
      tecnicosMT,
      tecnicosST,
      pdvs,
      categorias,
    });
  } catch (error) {
    console.error('GET /api/mantenimientos error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'mantenimiento', db)) {
      return NextResponse.json({ error: 'No tienes permisos para crear registros en Mantenimiento' }, { status: 403 });
    }

    const contentType = request.headers.get('content-type') || '';
    let body = {};
    let fileUrls = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      body = Object.fromEntries(formData.entries());

      const files = formData.getAll('evidencias');
      if (files && files.length > 0) {
        const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'mantenimientos');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

        for (const file of files) {
          if (file.name && file.size > 0) {
            const ext = path.extname(file.name) || '.jpg';
            const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
            const filePath = path.join(uploadDir, fileName);
            const buffer = Buffer.from(await file.arrayBuffer());
            fs.writeFileSync(filePath, buffer);
            fileUrls.push(`/uploads/mantenimientos/${fileName}`);
          }
        }
      }
    } else {
      body = await request.json();
    }

    const rolInt = parseInt(user.rol_id || 0);
    const esAdmin =
      ROLES_JEFE.includes(rolInt) ||
      hasActionPermission(user, 'mantenimiento', 'asignar_tickets', db) ||
      hasActionPermission(user, 'mantenimiento', 'gestionar_tablero', db);

    const origen = body.origen === 'novedad' ? 'novedad' : 'admin';
    if (origen === 'admin' && !esAdmin) {
      return NextResponse.json(
        { error: 'Solo el administrador o encargado de mantenimiento puede crear y asignar tickets administrativos. Usa "Reportar Novedad".' },
        { status: 403 }
      );
    }

    const { date: bogotaDate, dateTime: bogotaDateTime } = getBogotaNow();
    const pdvIdFinal = body.pdv_id ? parseInt(body.pdv_id, 10) : null;
    const descripcion = String(body.descripcion || '').trim();

    if (origen === 'novedad') {
      // REGLAS OBLIGATORIAS: Solo establecimiento, tipo de problema, descripción y evidencias opcionales.
      const tipoProblema = String(body.tipo_problema || '').trim();
      if (!pdvIdFinal || !tipoProblema || !descripcion) {
        return NextResponse.json(
          { error: 'Establecimiento, tipo de problema y descripción detallada son obligatorios.' },
          { status: 400 }
        );
      }

      const prefijo = 'MT';
      const id = generarId(db, prefijo);
      const numero_correlativo = parseInt(id.split('-')[1], 10);

      db.prepare(`
        INSERT INTO mantenimientos (
          id, prefijo, numero_correlativo, tipo_mantenimiento, tipo_problema, area_registro,
          pdv_id, descripcion, fecha_evidencia, fecha_registro, fecha_actualizacion,
          prioridad, estado, origen, user_id_registro, evidencias
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, prefijo, numero_correlativo, 'Correctivo', tipoProblema, 'Mantenimiento',
        pdvIdFinal, descripcion, bogotaDate, bogotaDateTime, bogotaDateTime,
        'Media', 'Pendiente', 'novedad', user.id, JSON.stringify(fileUrls)
      );

      db.prepare(`
        INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_nuevo, detalles_cambio, created_at)
        VALUES (?, ?, 'NOVEDAD', 'Pendiente', ?, ?)
      `).run(id, user.id, JSON.stringify({ origen: 'novedad', tipo_problema: tipoProblema, pdv_id: pdvIdFinal, evidencias: fileUrls.length }), bogotaDateTime);

      try {
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Crear',
          modulo: 'Mantenimiento',
          descripcion: `Reportó novedad ${id} (${tipoProblema}) en PDV #${pdvIdFinal}`,
          registro_afectado: id,
          datos_despues: { id, origen: 'novedad', tipo_problema: tipoProblema, pdv_id: pdvIdFinal },
          request,
        });
      } catch {}

      const nuevo = db.prepare('SELECT * FROM mantenimientos WHERE id = ?').get(id);
      return NextResponse.json({
        mantenimiento: nuevo,
        message: `Novedad ${id} reportada exitosamente. Quedó pendiente de revisión y asignación.`,
      }, { status: 201 });
    }

    // ===== CREACIÓN DE TICKET POR ADMINISTRADOR =====
    const tipoMantenimiento = String(body.tipo_mantenimiento || '').trim();
    const areaRegistro = String(body.area_registro || 'Mantenimiento').trim();
    const prioridad = ['Baja', 'Media', 'Alta', 'Urgente'].includes(body.prioridad) ? body.prioridad : 'Media';
    const tecnicoId = body.tecnico_id ? parseInt(body.tecnico_id, 10) : null;
    const fechaProgramada = body.fecha_programada ? String(body.fecha_programada).trim() : null;

    if (!pdvIdFinal || !tipoMantenimiento || !descripcion) {
      return NextResponse.json(
        { error: 'Establecimiento, tipo de mantenimiento y descripción son obligatorios.' },
        { status: 400 }
      );
    }

    let equipo_id_real = null;
    if (body.equipo_id && String(body.equipo_id).trim() !== '') {
      const cleanedId = String(body.equipo_id).trim();
      const equipo = db.prepare(`
        SELECT id FROM equipos
        WHERE LOWER(id) = LOWER(?)
           OR LOWER(json_extract(datos_tecnicos, '$.sticker')) = LOWER(?)
           OR LOWER(serie) = LOWER(?)
      `).get(cleanedId, cleanedId, cleanedId);
      if (equipo) equipo_id_real = equipo.id;
    }

    const prefijo = calcularPrefijo(areaRegistro);
    const id = generarId(db, prefijo);
    const numero_correlativo = parseInt(id.split('-')[1], 10);
    const estadoInicial = tecnicoId ? 'Asignado' : 'Pendiente';

    db.prepare(`
      INSERT INTO mantenimientos (
        id, prefijo, numero_correlativo, tipo_mantenimiento, tipo_problema, area_registro,
        area_hallazgo, equipo_id, pdv_id, descripcion, fecha_evidencia, fecha_registro, fecha_actualizacion,
        prioridad, fecha_programada, responsable_asignacion_id, tecnico_id, estado, origen,
        observaciones, user_id_registro, evidencias
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, prefijo, numero_correlativo, tipoMantenimiento, body.tipo_problema || tipoMantenimiento, areaRegistro,
      body.area_hallazgo || null, equipo_id_real, pdvIdFinal, descripcion, bogotaDate, bogotaDateTime, bogotaDateTime,
      prioridad, fechaProgramada, tecnicoId ? user.id : null, tecnicoId, estadoInicial, 'admin',
      body.observaciones || null, user.id, JSON.stringify(fileUrls)
    );

    db.prepare(`
      INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_nuevo, detalles_cambio, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      user.id,
      tecnicoId ? 'CREACION_Y_ASIGNACION' : 'CREACION',
      estadoInicial,
      JSON.stringify({ tipo: tipoMantenimiento, prioridad, tecnico_id: tecnicoId, pdv_id: pdvIdFinal, evidencias: fileUrls.length }),
      bogotaDateTime
    );

    if (tecnicoId && fechaProgramada) {
      try {
        const area_id = prefijo === 'ST' ? 7 : 3;
        db.prepare(`
          INSERT INTO eventos_calendario (pdv_id, user_id, area_id, titulo, descripcion, fecha, hora_inicio, hora_fin, tipo_evento, estado)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(pdvIdFinal, tecnicoId, area_id, `Ticket ${id}`, `${tipoMantenimiento} - ${descripcion}`, fechaProgramada, '08:00', '10:00', 'visita', 'programado');
      } catch {}
    }

    try {
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: prefijo === 'ST' ? 'Sistemas' : 'Mantenimiento',
        descripcion: `Creó ticket ${id} (${tipoMantenimiento} · ${prioridad}) para PDV #${pdvIdFinal}${tecnicoId ? ` asignado a técnico #${tecnicoId}` : ''}`,
        registro_afectado: id,
        datos_despues: { id, tipo_mantenimiento: tipoMantenimiento, prioridad, tecnico_id: tecnicoId, pdv_id: pdvIdFinal, estado: estadoInicial },
        request,
      });
    } catch {}

    const nuevo = db.prepare('SELECT * FROM mantenimientos WHERE id = ?').get(id);
    return NextResponse.json({
      mantenimiento: nuevo,
      message: `Ticket ${id} creado${tecnicoId ? ' y asignado' : ''} exitosamente`,
    }, { status: 201 });
  } catch (error) {
    console.error('POST /api/mantenimientos error:', error);
    return NextResponse.json({ error: 'Error del servidor: ' + error.message }, { status: 500 });
  }
}
