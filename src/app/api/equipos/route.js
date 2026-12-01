import { NextResponse } from 'next/server';

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id'); // e.g. 'EQ-1001'
    const pdvId = searchParams.get('pdv_id');

    const { getUserAssignedCityId } = require('@/lib/auth');
    const assignedCityId = getUserAssignedCityId(user, db);

    // Case 1: Fetch list of equipment for a PDV
    if (pdvId) {
      let q = `
        SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre
        FROM equipos e
        JOIN pdv p ON e.pdv_id = p.id
        JOIN ciudades c ON p.ciudad_id = c.id
        WHERE e.pdv_id = ? AND e.activo = 1
      `;
      const prms = [parseInt(pdvId)];
      if (assignedCityId) {
        q += ' AND p.ciudad_id = ?';
        prms.push(assignedCityId);
      }
      q += ' ORDER BY e.nombre';
      const list = db.prepare(q).all(...prms);
      return NextResponse.json({ equipos: list });
    }

    // Case 2: Fetch detailed info of a scanned QR
    if (!id) {
      return NextResponse.json({ error: 'ID de equipo, Sticker o QR requerido' }, { status: 400 });
    }

    const cleanedId = id.trim();
    const cleanDigits = cleanedId.replace(/[^a-zA-Z0-9]/g, '');
    const cleanNum = cleanedId.replace(/^[^0-9]+/, '').replace(/^0+/, ''); // e.g. PPP0000003372 -> 3372

    let equipo = db.prepare(`
      SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre
      FROM equipos e
      JOIN pdv p ON e.pdv_id = p.id
      JOIN ciudades c ON p.ciudad_id = c.id
      WHERE (
        LOWER(e.id) = LOWER(?)
        OR LOWER(json_extract(e.datos_tecnicos, '$.sticker')) = LOWER(?)
        OR LOWER(json_extract(e.datos_tecnicos, '$.activo_fijo')) = LOWER(?)
        OR LOWER(json_extract(e.datos_tecnicos, '$.referencia')) = LOWER(?)
        OR LOWER(e.serie) = LOWER(?)
        OR (length(?) >= 4 AND LOWER(e.id) LIKE LOWER(?) || '-%')
        OR (length(?) >= 4 AND REPLACE(REPLACE(LOWER(e.id), '-', ''), ' ', '') = LOWER(?))
        OR (length(?) >= 4 AND REPLACE(REPLACE(LOWER(json_extract(e.datos_tecnicos, '$.activo_fijo')), '-', ''), ' ', '') = LOWER(?))
        OR (length(?) >= 3 AND (
          LOWER(e.id) LIKE '%' || ? || '%'
          OR LOWER(e.serie) LIKE '%' || ? || '%'
          OR LOWER(json_extract(e.datos_tecnicos, '$.referencia')) LIKE '%' || ? || '%'
          OR LOWER(json_extract(e.datos_tecnicos, '$.activo_fijo')) LIKE '%' || ? || '%'
        ))
      ) AND e.activo = 1
      ORDER BY 
        CASE 
          WHEN LOWER(e.id) = LOWER(?) THEN 1
          WHEN LOWER(json_extract(e.datos_tecnicos, '$.referencia')) = LOWER(?) THEN 2
          WHEN LOWER(e.serie) = LOWER(?) THEN 3
          WHEN LOWER(json_extract(e.datos_tecnicos, '$.activo_fijo')) = LOWER(?) THEN 4
          ELSE 5
        END ASC
      LIMIT 1
    `).get(
      cleanedId, cleanedId, cleanedId, cleanedId, cleanedId,
      cleanedId, cleanedId,
      cleanDigits, cleanDigits,
      cleanDigits, cleanDigits,
      cleanNum, cleanNum, cleanNum, cleanNum, cleanNum,
      cleanedId, cleanedId, cleanedId, cleanedId
    );

    if (!equipo && cleanedId.length >= 3) {
      const sugerencias = db.prepare(`
        SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre
        FROM equipos e
        JOIN pdv p ON e.pdv_id = p.id
        JOIN ciudades c ON p.ciudad_id = c.id
        WHERE (
          LOWER(e.id) LIKE '%' || LOWER(?) || '%'
          OR LOWER(json_extract(e.datos_tecnicos, '$.sticker')) LIKE '%' || LOWER(?) || '%'
          OR LOWER(json_extract(e.datos_tecnicos, '$.activo_fijo')) LIKE '%' || LOWER(?) || '%'
          OR LOWER(json_extract(e.datos_tecnicos, '$.referencia')) LIKE '%' || LOWER(?) || '%'
          OR LOWER(e.serie) LIKE '%' || LOWER(?) || '%'
          OR LOWER(e.nombre) LIKE '%' || LOWER(?) || '%'
          OR (length(?) >= 3 AND (
            LOWER(e.id) LIKE '%' || ? || '%'
            OR LOWER(e.serie) LIKE '%' || ? || '%'
            OR LOWER(json_extract(e.datos_tecnicos, '$.referencia')) LIKE '%' || ? || '%'
          ))
        ) AND e.activo = 1
        ORDER BY 
          CASE 
            WHEN LOWER(e.id) = LOWER(?) THEN 1
            WHEN LOWER(json_extract(e.datos_tecnicos, '$.referencia')) = LOWER(?) THEN 2
            WHEN LOWER(e.id) LIKE '%' || LOWER(?) THEN 3
            ELSE 4
          END ASC
        LIMIT 10
      `).all(
        cleanedId, cleanedId, cleanedId, cleanedId, cleanedId, cleanedId,
        cleanNum, cleanNum, cleanNum, cleanNum,
        cleanedId, cleanedId, cleanedId
      );

      if (sugerencias.length === 1) {
        equipo = sugerencias[0];
      } else if (sugerencias.length > 1) {
        return NextResponse.json({ 
          error: `Se encontraron ${sugerencias.length} equipos coincidentes con "${cleanedId}". Por favor selecciona el correcto en la lista:`, 
          equipos_sugeridos: sugerencias 
        }, { status: 404 });
      }
    }

    if (!equipo) {
      return NextResponse.json({ error: 'Equipo no registrado o inactivo en el sistema' }, { status: 404 });
    }

    // Load recent maintenance visits for this specific equipment (using equipo_id)
    const mantenimientos = db.prepare(`
      SELECT m.id, m.fecha_evidencia as fecha, m.descripcion as observaciones, m.estado,
             m.solucion_aplicada, m.fecha_real_finalizacion, m.tipo_mantenimiento,
             u.nombre as auditor_nombre, m.evidencias, m.checklist_tareas
      FROM mantenimientos m
      LEFT JOIN users u ON m.tecnico_id = u.id
      WHERE m.equipo_id = ?
      ORDER BY m.fecha_registro DESC LIMIT 10
    `).all(equipo.id);

    // Fetch attached files (evidencias) for each maintenance service
    for (const m of mantenimientos) {
      // Intentar mapear las nuevas evidencias si existen
      if (m.evidencias) {
        try {
          const arr = JSON.parse(m.evidencias);
          m.evidencias_lista = arr.map(a => ({ ruta_archivo: a }));
        } catch (e) {
          m.evidencias_lista = [];
        }
      } else {
        m.evidencias_lista = [];
      }
    }



    const archivos = db.prepare(`
      SELECT a.*, u.nombre as usuario_nombre
      FROM archivos_repositorio a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.categoria = 'equipo' AND a.referencia_id = ?
      ORDER BY a.created_at DESC
    `).all(String(equipo.id));

    for (const a of archivos) {
      const bytes = a.tamano_bytes || 0;
      if (bytes === 0) a.tamano_texto = 'Desconocido';
      else if (bytes < 1024) a.tamano_texto = bytes + ' B';
      else if (bytes < 1024 * 1024) a.tamano_texto = (bytes / 1024).toFixed(1) + ' KB';
      else a.tamano_texto = (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    return NextResponse.json({ equipo, mantenimientos, archivos });
  } catch (error) {
    console.error('Equipos GET error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const body = await request.json();

    // Case 1: Register/Create new equipment
    if (body.is_creation) {
      const { hasPermission } = require('@/lib/auth');
      if (!hasPermission(user, 'equipos', db)) {
        return NextResponse.json({ error: 'No tienes permisos para registrar equipos' }, { status: 403 });
      }

      const { id, nombre, pdv_id, marca, modelo, serie, datos_tecnicos, proximo_mantenimiento } = body;

      if (!id || !nombre || !pdv_id) {
        return NextResponse.json({ error: 'Faltan datos obligatorios (Código/Sticker, Nombre, Punto de Venta)' }, { status: 400 });
      }

      const cleanedId = id.trim();

      // Check duplicate primary key
      const duplicate = db.prepare('SELECT id FROM equipos WHERE LOWER(id) = LOWER(?)').get(cleanedId);
      if (duplicate) {
        return NextResponse.json({ error: 'El código/Sticker ya está registrado para otro equipo.' }, { status: 400 });
      }

      db.prepare(`
        INSERT INTO equipos (id, nombre, pdv_id, marca, modelo, serie, datos_tecnicos, ultimo_mantenimiento, proximo_mantenimiento, activo)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 1)
      `).run(
        cleanedId,
        nombre,
        parseInt(pdv_id),
        marca || null,
        modelo || null,
        serie || null,
        datos_tecnicos || '{}',
        proximo_mantenimiento || null
      );

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Equipos',
        descripcion: `Registró nuevo equipo ${cleanedId} (${nombre}) en PDV #${pdv_id}`,
        registro_afectado: cleanedId,
        datos_despues: { id: cleanedId, nombre, pdv_id: parseInt(pdv_id), marca, modelo, serie, proximo_mantenimiento },
        request
      });

      return NextResponse.json({ message: 'Equipo registrado exitosamente' });
    }

    // Case 2: Existing Maintenance log flow
    const { equipo_id, observaciones, proximo_mantenimiento, soportes } = body;

    if (!equipo_id || !observaciones || !proximo_mantenimiento) {
      return NextResponse.json({ error: 'Faltan datos obligatorios (Equipo, Observaciones, Próximo Mantenimiento)' }, { status: 400 });
    }

    // Check if equipment exists
    const equipo = db.prepare('SELECT id, pdv_id, ultimo_mantenimiento, proximo_mantenimiento FROM equipos WHERE id = ?').get(equipo_id);
    if (!equipo) {
      return NextResponse.json({ error: 'Equipo no encontrado' }, { status: 404 });
    }

    const hoy = new Date().toISOString().split('T')[0];

    // Update equipment dates
    db.prepare('UPDATE equipos SET ultimo_mantenimiento = ?, proximo_mantenimiento = ? WHERE id = ?')
      .run(hoy, proximo_mantenimiento, equipo_id);

    // Log a closed visit for this maintenance (area_id = 3, tipo_visita_id = 3)
    const result = db.prepare(`
      INSERT INTO visitas (
        pdv_id, user_id, area_id, tipo_visita_id, plantilla_id, 
        fecha, hora_inicio, hora_fin, responsable_id, estado, 
        observaciones, equipo_id
      ) VALUES (?, ?, 3, 3, NULL, ?, '08:00', '09:00', ?, 'cerrada', ?, ?)
    `).run(
      equipo.pdv_id,
      user.id,
      hoy,
      user.id,
      observaciones,
      equipo_id
    );

    const visitId = result.lastInsertRowid;

    // Log historical action
    db.prepare(`
      INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
      VALUES (?, 'finalizar', ?, ?)
    `).run(visitId, user.id, 'Mantenimiento reportado y cerrado desde Inventario/Ficha Técnica');

    // Insert uploaded documents/invoices
    if (soportes && Array.isArray(soportes)) {
      const insertStmt = db.prepare(`
        INSERT INTO evidencias (visita_id, tipo, ruta_archivo, nombre_archivo, etiqueta)
        VALUES (?, 'documento', ?, ?, 'soporte')
      `);
      for (const s of soportes) {
        if (s.url) {
          insertStmt.run(visitId, s.url, s.nombre || 'Soporte');
        }
      }
    }

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Equipos',
      descripcion: `Registró mantenimiento en ficha técnica del equipo ${equipo_id}`,
      registro_afectado: equipo_id,
      datos_antes: { ultimo_mantenimiento: equipo.ultimo_mantenimiento, proximo_mantenimiento: equipo.proximo_mantenimiento },
      datos_despues: { ultimo_mantenimiento: hoy, proximo_mantenimiento, observaciones },
      request
    });

    return NextResponse.json({
      message: 'Mantenimiento registrado exitosamente',
      ultimo_mantenimiento: hoy,
      proximo_mantenimiento: proximo_mantenimiento
    });
  } catch (error) {
    console.error('Equipos POST error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    // Auth check
    const db = getDb();
    const { hasPermission } = require('@/lib/auth');
    if (!hasPermission(user, 'equipos', db)) {
      return NextResponse.json({ error: 'No tienes permisos para modificar equipos' }, { status: 403 });
    }
    const { id, nombre, pdv_id, marca, modelo, serie, datos_tecnicos, activo } = await request.json();

    if (!id || !nombre || !pdv_id) {
      return NextResponse.json({ error: 'Faltan datos obligatorios (Código, Nombre, Punto de Venta)' }, { status: 400 });
    }

    // Verify if it exists
    const existing = db.prepare('SELECT * FROM equipos WHERE id = ?').get(id);
    if (!existing) {
      return NextResponse.json({ error: 'El equipo no existe' }, { status: 404 });
    }

    const nextActivo = activo !== undefined ? parseInt(activo) : 1;

    db.prepare(`
      UPDATE equipos 
      SET nombre = ?, pdv_id = ?, marca = ?, modelo = ?, serie = ?, datos_tecnicos = ?, activo = ?
      WHERE id = ?
    `).run(
      nombre,
      parseInt(pdv_id),
      marca || null,
      modelo || null,
      serie || null,
      datos_tecnicos || '{}',
      nextActivo,
      id
    );

    let prevDt = {};
    let nextDt = {};
    try { prevDt = typeof existing.datos_tecnicos === 'string' ? JSON.parse(existing.datos_tecnicos || '{}') : (existing.datos_tecnicos || {}); } catch {}
    try { nextDt = typeof datos_tecnicos === 'string' ? JSON.parse(datos_tecnicos || '{}') : (datos_tecnicos || {}); } catch {}

    const dtKeys = [...new Set([...Object.keys(prevDt), ...Object.keys(nextDt)])];
    const dtAntes = {};
    const dtDespues = {};
    for (const k of dtKeys) {
      dtAntes[`dt_${k}`] = prevDt[k] ?? null;
      dtDespues[`dt_${k}`] = nextDt[k] ?? null;
    }

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: nextActivo === 0 && existing.activo === 1 ? 'Eliminar' : 'Editar',
      modulo: 'Equipos',
      descripcion: nextActivo === 0 && existing.activo === 1
        ? `Desactivó/dio de baja el equipo ${id} (${nombre})`
        : `Editó ficha técnica del equipo ${id} (${nombre})`,
      registro_afectado: id,
      datos_antes: { nombre: existing.nombre, pdv_id: existing.pdv_id, marca: existing.marca, modelo: existing.modelo, serie: existing.serie, activo: existing.activo, ...dtAntes },
      datos_despues: { nombre, pdv_id: parseInt(pdv_id), marca: marca || null, modelo: modelo || null, serie: serie || null, activo: nextActivo, ...dtDespues },
      request
    });

    return NextResponse.json({ message: 'Equipo actualizado exitosamente' });
  } catch (error) {
    console.error('Equipos PUT error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
