import { NextResponse } from 'next/server';

const getAreaIdFromRol = (rolId) => {
  const rol = parseInt(rolId);
  if (rol === 1) return 'admin'; // Admin has master override
  if (rol === 2 || rol === 10) return 1; // Coordinator / Auxiliar Operaciones -> Operaciones
  if (rol === 3 || rol === 11) return 2; // SST / Auxiliar SST -> SST
  if (rol === 4 || rol === 12) return 3; // Mantenimiento / Auxiliar Mantenimiento -> Mantenimiento
  if (rol === 5 || rol === 13) return 4; // Calidad / Auxiliar Calidad -> Calidad
  if (rol === 6 || rol === 14) return 5; // DRH / Auxiliar DRH -> DRH
  if (rol === 7 || rol === 15) return 6; // Formación / Auxiliar Formación -> Formación
  if (rol === 9 || rol === 16) return 7; // Jefe Sistemas / Auxiliar Sistemas -> Sistemas
  return null;
};

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const pdvId = searchParams.get('pdv_id');
    const areaId = searchParams.get('area_id');
    const getEvidenciasVisitaId = searchParams.get('visita_id');

    // If query is for evidences of a single visit
    if (getEvidenciasVisitaId) {
      const evidencias = db.prepare('SELECT * FROM evidencias WHERE visita_id = ? ORDER BY id').all(parseInt(getEvidenciasVisitaId));
      return NextResponse.json({ evidencias });
    }

    let query = `
      SELECT v.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre,
             a.nombre as area_nombre, a.color as area_color, a.tipo_flujo as area_tipo_flujo,
             tv.nombre as tipo_visita_nombre,
             u.nombre as usuario_nombre, r.nombre as responsable_nombre,
             r.avatar as responsable_avatar, r.rol_id as responsable_rol_id,
             e.nombre as equipo_nombre, e.marca as equipo_marca, e.modelo as equipo_modelo, e.serie as equipo_serie,
             cat.nombre as categoria_nombre, cat_padre.nombre as categoria_padre_nombre
      FROM visitas v
      JOIN pdv p ON v.pdv_id = p.id
      JOIN ciudades c ON p.ciudad_id = c.id
      JOIN areas a ON v.area_id = a.id
      LEFT JOIN tipos_visita tv ON v.tipo_visita_id = tv.id
      JOIN users u ON v.user_id = u.id
      LEFT JOIN users r ON v.responsable_id = r.id
      LEFT JOIN equipos e ON v.equipo_id = e.id
      LEFT JOIN categorias_visita cat ON v.categoria_id = cat.id
      LEFT JOIN categorias_visita cat_padre ON cat.padre_id = cat_padre.id
      WHERE 1=1
    `;
    const params = [];
    
    // Devolver todas para Admin, pero filtrar para los otros roles
    const rolInt = parseInt(user.rol_id);
    if (rolInt === 17) {
      const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
      const activePdvId = dbUser ? dbUser.pdv_id : null;
      query += " AND v.pdv_id = ? AND v.estado IN ('finalizada', 'cerrada', 'completada')";
      params.push(activePdvId);
    } else {
      const isAuxiliar = [10, 11, 12, 13, 14, 15, 16].includes(rolInt);
      if (isAuxiliar) {
        query += ' AND v.responsable_id = ?';
        params.push(user.id);
      } else {
        const userArea = getAreaIdFromRol(user.rol_id);
        if (userArea && userArea !== 'admin') {
          query += ' AND v.area_id = ?';
          params.push(userArea);
        }
      }
    }

    const { getUserAssignedCityId } = require('@/lib/auth');
    const assignedCityId = getUserAssignedCityId(user, db);
    if (assignedCityId && rolInt !== 17) {
      query += ' AND p.ciudad_id = ?';
      params.push(assignedCityId);
    }

    if (pdvId) { query += ' AND v.pdv_id = ?'; params.push(pdvId); }
    if (areaId) { query += ' AND v.area_id = ?'; params.push(areaId); }
    
    query += ' ORDER BY v.created_at DESC LIMIT 100';
    const visitas = db.prepare(query).all(...params);
    const areas = db.prepare('SELECT * FROM areas WHERE activa = 1').all();
    const tiposVisita = db.prepare('SELECT * FROM tipos_visita WHERE activo = 1').all();
    const plantillas = db.prepare('SELECT * FROM plantillas WHERE activa = 1').all();
    // Return all categories (hierarchical) for Mantenimiento (3) and Sistemas (7)
    const categorias = db.prepare(`
      SELECT c.*, p.nombre as padre_nombre
      FROM categorias_visita c
      LEFT JOIN categorias_visita p ON c.padre_id = p.id
      WHERE c.activa = 1
      ORDER BY c.area_id, c.padre_id NULLS FIRST, c.nombre
    `).all();
    return NextResponse.json({ visitas, areas, tiposVisita, plantillas, categorias });
  } catch (error) {
    console.error('Visitas GET error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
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
    const { 
      pdv_id, area_id, tipo_visita_id, plantilla_id, 
      fecha, hora_inicio, hora_fin, datos_formulario, 
      responsable_id, fecha_compromiso, observaciones, evidencias,
      evento_id, repuestos, firma_auxiliar, hallazgos, acciones_correctivas, equipo_id,
      categoria_id
    } = body;
    
    if (!pdv_id || !area_id || !tipo_visita_id || !fecha) {
      return NextResponse.json({ error: 'Campos requeridos faltantes' }, { status: 400 });
    }
    
    // Determine initial version_checklist if not explicitly passed
    let initialVersion = body.version_checklist || 1;
    if (!body.version_checklist && plantilla_id) {
      try {
        const t = db.prepare('SELECT version FROM plantillas WHERE id = ?').get(plantilla_id);
        if (t && t.version) initialVersion = t.version;
      } catch (e) {}
    }

    // Si el usuario es Auxiliar y no se especifica responsable_id, se le asigna a sí mismo
    const isAuxiliar = [10, 11, 12, 13, 14, 15, 16].includes(parseInt(user.rol_id));
    const finalResponsableId = responsable_id || (isAuxiliar ? user.id : null);

    // Insert visit (when directly creating a completed visit, usually by coordinators/admin)
    const result = db.prepare(`
      INSERT INTO visitas (pdv_id, user_id, area_id, tipo_visita_id, plantilla_id, fecha, hora_inicio, hora_fin, datos_formulario, responsable_id, fecha_compromiso, estado, observaciones, repuestos, firma_auxiliar, hallazgos, acciones_correctivas, evento_id, equipo_id, categoria_id, version_checklist, campos_personalizados, historial_versiones)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completada', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      pdv_id, user.id, area_id, tipo_visita_id, plantilla_id || null, 
      fecha, hora_inicio || null, hora_fin || null, 
      JSON.stringify(datos_formulario || {}), 
      finalResponsableId, fecha_compromiso || null, observaciones || null,
      repuestos || null, firma_auxiliar || null, hallazgos || null, acciones_correctivas || null,
      evento_id || null, equipo_id || null, categoria_id || null,
      initialVersion,
      body.campos_personalizados ? (typeof body.campos_personalizados === 'string' ? body.campos_personalizados : JSON.stringify(body.campos_personalizados)) : null,
      body.historial_versiones ? (typeof body.historial_versiones === 'string' ? body.historial_versiones : JSON.stringify(body.historial_versiones)) : '[]'
    );

    const visitId = result.lastInsertRowid;

    // Insert evidences if supplied
    if (evidencias && Array.isArray(evidencias)) {
      const insertEvidencia = db.prepare(`
        INSERT INTO evidencias (visita_id, tipo, ruta_archivo, nombre_archivo, etiqueta)
        VALUES (?, 'foto', ?, ?, ?)
      `);
      for (const ev of evidencias) {
        if (ev.url) {
          insertEvidencia.run(visitId, ev.url, ev.nombre || 'Archivo', ev.etiqueta || 'soporte');
        }
      }
    }

    // Mark calendar event as completed if linked
    if (evento_id) {
      db.prepare("UPDATE eventos_calendario SET estado = 'completado' WHERE id = ?").run(parseInt(evento_id));
      db.prepare("UPDATE solicitudes_visita SET estado = 'cerrada' WHERE evento_id = ?").run(parseInt(evento_id));
    }

    db.prepare(`
      INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
      VALUES (?, 'creada', ?, 'Visita registrada directamente (Checklist v' || ? || ')')
    `).run(visitId, user.id, initialVersion);

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Visitas',
      descripcion: `Registró visita completada #${visitId} en PDV #${pdv_id} (${fecha})`,
      registro_afectado: `VIS-${visitId}`,
      datos_despues: { id: visitId, pdv_id, area_id, fecha, estado: 'completada' },
      request
    });
    
    return NextResponse.json({ id: visitId, message: 'Visita registrada correctamente y evento de calendario completado' });
  } catch (error) {
    console.error('Create visita error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    
    const db = getDb();
    const { id, action, ...data } = await request.json();

    if (!id || !action) {
      return NextResponse.json({ error: 'ID y acción son requeridos' }, { status: 400 });
    }

    const visit = db.prepare('SELECT * FROM visitas WHERE id = ?').get(id);
    if (!visit) {
      return NextResponse.json({ error: 'Visita no encontrada' }, { status: 404 });
    }

    if (action === 'iniciar') {
      const nowTime = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
      db.prepare("UPDATE visitas SET hora_inicio = ?, estado = 'en_progreso' WHERE id = ?").run(nowTime, id);
      
      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, 'iniciar_trabajo', ?, ?)
      `).run(id, user.id, `Trabajo iniciado a las ${nowTime}`);

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Editar',
        modulo: 'Visitas',
        descripcion: `Inició en sitio la visita programada #${id} a las ${nowTime}`,
        registro_afectado: `VIS-${id}`,
        datos_antes: { estado: visit.estado },
        datos_despues: { estado: 'en_progreso', hora_inicio: nowTime },
        request
      });
      
      return NextResponse.json({ message: 'Trabajo iniciado correctamente', hora_inicio: nowTime });
    }

    if (action === 'editar_checklist_visita') {
      const { campos_personalizados, version_checklist, nota_version } = data;
      let historial = [];
      try {
        historial = JSON.parse(visit.historial_versiones || '[]');
      } catch (e) {}
      
      const verNum = version_checklist || (visit.version_checklist || 1) + 1;
      const camposObj = typeof campos_personalizados === 'string' ? JSON.parse(campos_personalizados || '[]') : (campos_personalizados || []);
      
      historial.push({
        version: verNum,
        fecha: new Date().toISOString(),
        usuario: user.nombre || 'Usuario',
        nota: nota_version || 'Personalización de ítems para esta inspección',
        campos: camposObj
      });

      const camposStr = JSON.stringify(camposObj);

      db.prepare(`
        UPDATE visitas
        SET version_checklist = ?, campos_personalizados = ?, historial_versiones = ?
        WHERE id = ?
      `).run(verNum, camposStr, JSON.stringify(historial), id);

      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, 'version_checklist', ?, ?)
      `).run(id, user.id, `Checklist personalizado (Versión v${verNum})`);

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Editar',
        modulo: 'Visitas',
        descripcion: `Personalizó ítems del checklist para la visita #${id} (v${verNum})`,
        registro_afectado: `VIS-${id}`,
        datos_antes: { version_checklist: visit.version_checklist || 1 },
        datos_despues: { version_checklist: verNum, nota: nota_version || null },
        request
      });

      return NextResponse.json({ message: `Ítems del checklist de la visita actualizados (v${verNum})`, version: verNum });
    }

    if (action === 'guardar_progreso') {
      const { datos_formulario, observaciones, version_checklist, campos_personalizados, historial_versiones } = data;
      db.prepare(`
        UPDATE visitas 
        SET datos_formulario = ?, observaciones = COALESCE(?, observaciones),
            version_checklist = COALESCE(?, version_checklist),
            campos_personalizados = COALESCE(?, campos_personalizados),
            historial_versiones = COALESCE(?, historial_versiones)
        WHERE id = ?
      `).run(
        JSON.stringify(datos_formulario || {}),
        observaciones || null,
        version_checklist || null,
        campos_personalizados ? (typeof campos_personalizados === 'string' ? campos_personalizados : JSON.stringify(campos_personalizados)) : null,
        historial_versiones ? (typeof historial_versiones === 'string' ? historial_versiones : JSON.stringify(historial_versiones)) : null,
        id
      );
      
      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, 'guardar_progreso', ?, 'Progreso del formulario guardado temporalmente')
      `).run(id, user.id);

      return NextResponse.json({ message: 'Progreso guardado exitosamente' });
    }

    if (action === 'finalizar') {
      const { 
        datos_formulario, observaciones, evidencias, repuestos, 
        firma_auxiliar, hallazgos, acciones_correctivas, tipo_visita_id, plantilla_id,
        firma_pdv, solicitante_nombre, solicitante_documento, solicitante_telefono, equipo_id,
        categoria_id, version_checklist, campos_personalizados, historial_versiones
      } = data;
      
      const nowTime = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
      const isJefeExecuting = [1, 2, 3, 4, 5, 6, 7, 9].includes(parseInt(user.rol_id));
      const targetEstado = isJefeExecuting ? 'cerrada' : 'finalizada';
      
      db.prepare(`
        UPDATE visitas 
        SET hora_fin = ?, datos_formulario = ?, observaciones = ?, repuestos = ?, 
            firma_auxiliar = ?, hallazgos = ?, acciones_correctivas = ?, 
            tipo_visita_id = COALESCE(?, tipo_visita_id), plantilla_id = COALESCE(?, plantilla_id),
            firma_pdv = ?, solicitante_nombre = ?, solicitante_documento = ?, solicitante_telefono = ?,
            equipo_id = ?, categoria_id = COALESCE(?, categoria_id), estado = ?,
            version_checklist = COALESCE(?, version_checklist),
            campos_personalizados = COALESCE(?, campos_personalizados),
            historial_versiones = COALESCE(?, historial_versiones)
        WHERE id = ?
      `).run(
        nowTime,
        JSON.stringify(datos_formulario || {}),
        observaciones || null,
        repuestos || null,
        firma_auxiliar || null,
        hallazgos || null,
        acciones_correctivas || null,
        tipo_visita_id || null,
        plantilla_id || null,
        firma_pdv || null,
        solicitante_nombre || null,
        solicitante_documento || null,
        solicitante_telefono || null,
        equipo_id || null,
        categoria_id || null,
        targetEstado,
        version_checklist || null,
        campos_personalizados ? (typeof campos_personalizados === 'string' ? campos_personalizados : JSON.stringify(campos_personalizados)) : null,
        historial_versiones ? (typeof historial_versiones === 'string' ? historial_versiones : JSON.stringify(historial_versiones)) : null,
        id
      );

      // Eliminar evidencias existentes para esta visita si vamos a sobreescribir
      if (evidencias && evidencias.length > 0) {
        db.prepare('DELETE FROM evidencias WHERE visita_id = ?').run(id);
        const insertEvidencia = db.prepare(`
          INSERT INTO evidencias (visita_id, tipo, ruta_archivo, nombre_archivo, etiqueta)
          VALUES (?, 'foto', ?, ?, ?)
        `);
        for (const ev of evidencias) {
          if (ev.url) {
            insertEvidencia.run(id, ev.url, ev.nombre || 'Archivo', ev.etiqueta || 'soporte');
          }
        }
      }

      if (isJefeExecuting && visit.evento_id) {
        db.prepare("UPDATE eventos_calendario SET estado = 'completado' WHERE id = ?").run(visit.evento_id);
        db.prepare("UPDATE solicitudes_visita SET estado = 'cerrada' WHERE evento_id = ?").run(visit.evento_id);
      }

      const detalleAccion = isJefeExecuting 
        ? `Trabajo y inspección ejecutados directamente por Jefatura/Admin a las ${nowTime}. Aprobado inmediato (cerrada).`
        : `Trabajo finalizado a las ${nowTime}. Esperando aprobación.`;

      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, ?, ?, ?)
      `).run(id, isJefeExecuting ? 'aprobar_visita_inmediata' : 'finalizar_trabajo', user.id, detalleAccion);

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: isJefeExecuting ? 'Aprobar' : 'Editar',
        modulo: 'Visitas',
        descripcion: isJefeExecuting ? `Ejecutó y cerró inmediatamente la visita #${id}` : `Finalizó ejecución de visita #${id} y envió a aprobación`,
        registro_afectado: `VIS-${id}`,
        datos_antes: { estado: visit.estado },
        datos_despues: { estado: targetEstado, hora_fin: nowTime },
        request
      });

      return NextResponse.json({ 
        message: isJefeExecuting ? 'Inspección completada y aprobada inmediatamente por Jefatura (cerrada)' : 'Visita enviada al Jefe para su aprobación' 
      });
    }

    if (action === 'aprobar') {
      // Block PDV users from approving visits
      if (parseInt(user.rol_id) === 17) {
        return NextResponse.json({ error: 'Los usuarios de Punto de Venta no pueden aprobar visitas.' }, { status: 403 });
      }
      const { firma_jefe, comentarios_jefe } = data;
      
      db.prepare(`
        UPDATE visitas 
        SET firma_jefe = ?, comentarios_jefe = ?, estado = 'cerrada' 
        WHERE id = ?
      `).run(firma_jefe || null, comentarios_jefe || null, id);

      if (visit.evento_id) {
        db.prepare("UPDATE eventos_calendario SET estado = 'completado' WHERE id = ?").run(visit.evento_id);
        db.prepare("UPDATE solicitudes_visita SET estado = 'cerrada' WHERE evento_id = ?").run(visit.evento_id);
      }

      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, 'aprobar_visita', ?, ?)
      `).run(id, user.id, `Visita aprobada y cerrada. ${comentarios_jefe ? 'Comentarios: ' + comentarios_jefe : ''}`);

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Aprobar',
        modulo: 'Visitas',
        descripcion: `Aprobó y cerró la visita #${id}${comentarios_jefe ? ` (${comentarios_jefe.slice(0, 60)})` : ''}`,
        registro_afectado: `VIS-${id}`,
        datos_antes: { estado: visit.estado },
        datos_despues: { estado: 'cerrada', comentarios_jefe: comentarios_jefe || null },
        request
      });

      return NextResponse.json({ message: 'Visita aprobada y cerrada exitosamente' });
    }

    if (action === 'devolver') {
      // Block PDV users from returning visits
      if (parseInt(user.rol_id) === 17) {
        return NextResponse.json({ error: 'Los usuarios de Punto de Venta no pueden gestionar visitas.' }, { status: 403 });
      }
      const { comentarios_jefe } = data;

      if (!comentarios_jefe) {
        return NextResponse.json({ error: 'Debe especificar el motivo de devolución en los comentarios' }, { status: 400 });
      }

      db.prepare(`
        UPDATE visitas 
        SET comentarios_jefe = ?, estado = 'devuelta' 
        WHERE id = ?
      `).run(comentarios_jefe, id);

      db.prepare(`
        INSERT INTO historial_visitas (visita_id, accion, user_id, detalle)
        VALUES (?, 'devolver_visita', ?, ?)
      `).run(id, user.id, `Visita devuelta al Auxiliar. Razón: ${comentarios_jefe}`);

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Rechazar',
        modulo: 'Visitas',
        descripcion: `Devolvió la visita #${id} para corrección: ${comentarios_jefe.slice(0, 80)}`,
        registro_afectado: `VIS-${id}`,
        datos_antes: { estado: visit.estado },
        datos_despues: { estado: 'devuelta', comentarios_jefe },
        request
      });

      return NextResponse.json({ message: 'Visita devuelta al Auxiliar para correcciones' });
    }

    return NextResponse.json({ error: 'Acción no soportada' }, { status: 400 });
  } catch (error) {
    console.error('Update visita error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID de visita requerido' }, { status: 400 });

    const db = getDb();
    const visita = db.prepare('SELECT id, pdv_id, area_id, fecha, estado, user_id, evento_id FROM visitas WHERE id = ?').get(id);
    if (!visita) return NextResponse.json({ error: 'Visita no encontrada' }, { status: 404 });

    // Permisos: Admin (1), Jefe/Coordinador (2-9), o creador de la visita
    if (parseInt(user.rol_id) !== 1 && parseInt(user.rol_id) > 9 && parseInt(visita.user_id) !== parseInt(user.id)) {
      return NextResponse.json({ error: 'No tienes permisos para eliminar esta visita' }, { status: 403 });
    }

    const deleteTx = db.transaction(() => {
      db.prepare('DELETE FROM evidencias WHERE visita_id = ?').run(id);
      db.prepare('DELETE FROM historial_visitas WHERE visita_id = ?').run(id);
      db.prepare('DELETE FROM historial_secciones_calidad WHERE visita_id = ?').run(id);
      db.prepare('DELETE FROM visitas WHERE id = ?').run(id);
      if (visita.evento_id) {
        const otherVisits = db.prepare('SELECT COUNT(*) as count FROM visitas WHERE evento_id = ?').get(visita.evento_id);
        if (otherVisits && otherVisits.count === 0) {
          db.prepare("UPDATE solicitudes_visita SET evento_id = NULL, estado = 'pendiente' WHERE evento_id = ?").run(visita.evento_id);
          db.prepare('DELETE FROM eventos_calendario WHERE id = ?').run(visita.evento_id);
        }
      }
    });
    deleteTx();

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Visitas',
      descripcion: `Eliminó la visita #${id} (PDV #${visita.pdv_id} · ${visita.fecha})`,
      registro_afectado: `VIS-${id}`,
      datos_antes: visita,
      request
    });

    return NextResponse.json({ success: true, message: 'Visita eliminada exitosamente' });
  } catch (error) {
    console.error('Error al eliminar visita:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
