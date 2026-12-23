import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission } from '@/lib/auth';
import { moduloDePrefijo, esAdminDeModulo } from '@/lib/mantenimientoScope';
import fs from 'fs';
import path from 'path';

const ESTADOS_VALIDOS = ['Pendiente', 'Asignado', 'En proceso', 'En espera de repuestos', 'Resuelto', 'Cerrado'];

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

export async function GET(request, { params }) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { id } = await params;
    const targetMod = moduloDePrefijo(String(id || '').split('-')[0]);
    if (!hasPermission(user, targetMod, db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a este módulo' }, { status: 403 });
    }

    const mantenimiento = db.prepare(`
      SELECT m.*,
        ur.nombre as usuario_registro_nombre, ur.email as usuario_registro_email,
        ua.nombre as responsable_asignacion_nombre,
        ut.nombre as tecnico_nombre, ut.email as tecnico_email,
        e.nombre as equipo_nombre, e.marca as equipo_marca, e.modelo as equipo_modelo, e.serie as equipo_serie,
        p.nombre as pdv_nombre, c.nombre as ciudad_nombre
      FROM mantenimientos m
      LEFT JOIN users ur ON m.user_id_registro = ur.id
      LEFT JOIN users ua ON m.responsable_asignacion_id = ua.id
      LEFT JOIN users ut ON m.tecnico_id = ut.id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN pdv p ON p.id = COALESCE(m.pdv_id, e.pdv_id, ur.pdv_id)
      LEFT JOIN ciudades c ON p.ciudad_id = c.id
      WHERE m.id = ?
    `).get(id);

    if (!mantenimiento) {
      return NextResponse.json({ error: 'Ticket no encontrado' }, { status: 404 });
    }

    const rolInt = parseInt(user.rol_id || 0);
    const esAdmin = esAdminDeModulo(user, moduloDePrefijo(mantenimiento.prefijo), db);
    const dbUserRow = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
    const samePdv = rolInt === 17 && dbUserRow?.pdv_id && parseInt(mantenimiento.pdv_id) === parseInt(dbUserRow.pdv_id);

    if (!esAdmin && mantenimiento.tecnico_id !== user.id && mantenimiento.user_id_registro !== user.id && !samePdv) {
      return NextResponse.json({ error: 'No tienes permisos para consultar este ticket' }, { status: 403 });
    }

    const historial = db.prepare(`
      SELECT h.*, u.nombre as user_nombre
      FROM historial_mantenimientos h
      LEFT JOIN users u ON h.user_id = u.id
      WHERE h.mantenimiento_id = ?
      ORDER BY h.created_at ASC, h.id ASC
    `).all(id);

    return NextResponse.json({ mantenimiento, historial });
  } catch (error) {
    console.error('GET /api/mantenimientos/[id] error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { id } = await params;
    const actual = db.prepare('SELECT * FROM mantenimientos WHERE id = ?').get(id);
    if (!actual) return NextResponse.json({ error: 'Ticket no encontrado' }, { status: 404 });

    const targetMod = moduloDePrefijo(actual.prefijo);
    const moduloLabel = actual.prefijo === 'ST' ? 'Sistemas' : 'Mantenimiento';
    if (!hasPermission(user, targetMod, db)) {
      return NextResponse.json({ error: `No tienes permiso para gestionar tickets de ${moduloLabel}` }, { status: 403 });
    }

    const esAdmin = esAdminDeModulo(user, targetMod, db);

    const contentType = request.headers.get('content-type') || '';
    let body = {};
    let fileUrls = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      body = Object.fromEntries(formData.entries());

      const files = [...formData.getAll('evidencias_cierre'), ...formData.getAll('evidencias')];
      if (files && files.length > 0) {
        const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'mantenimientos');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

        for (const file of files) {
          if (file && file.name && file.size > 0) {
            const ext = path.extname(file.name) || '.jpg';
            const fileName = `seg-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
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

    const accion = body.accion;
    const { dateTime: bogotaDateTime } = getBogotaNow();

    // ===== 1. ASIGNAR / REASIGNAR TÉCNICO (SOLO ADMIN / JEFE) =====
    if (accion === 'asignar' || accion === 'reasignar') {
      if (!esAdmin) {
        return NextResponse.json({ error: 'No tienes permisos para asignar o reasignar técnicos.' }, { status: 403 });
      }
      const tecnicoId = parseInt(body.tecnico_id, 10);
      if (!tecnicoId) {
        return NextResponse.json({ error: 'Debes seleccionar un técnico responsable.' }, { status: 400 });
      }

      const nextPrioridad = ['Baja', 'Media', 'Alta', 'Urgente'].includes(body.prioridad)
        ? body.prioridad
        : actual.prioridad;
      const fechaProg = body.fecha_programada ? String(body.fecha_programada).trim() : actual.fecha_programada;
      const obsAsignacion = body.observaciones_asignacion !== undefined ? String(body.observaciones_asignacion).trim() : actual.observaciones_asignacion;
      const nextEstado = actual.estado === 'Pendiente' || actual.estado === 'Asignado' ? 'Asignado' : actual.estado;
      const isReasign = Boolean(actual.tecnico_id && actual.tecnico_id !== tecnicoId);

      db.prepare(`
        UPDATE mantenimientos
        SET tecnico_id = ?,
            fecha_programada = ?,
            prioridad = ?,
            observaciones_asignacion = ?,
            estado = ?,
            responsable_asignacion_id = ?,
            fecha_actualizacion = ?
        WHERE id = ?
      `).run(tecnicoId, fechaProg || null, nextPrioridad, obsAsignacion || null, nextEstado, user.id, bogotaDateTime, id);

      const tecObj = db.prepare('SELECT id, nombre, email FROM users WHERE id = ?').get(tecnicoId);
      db.prepare(`
        INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_anterior, estado_nuevo, detalles_cambio, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        user.id,
        isReasign ? 'REASIGNACION' : 'ASIGNACION',
        actual.estado,
        nextEstado,
        JSON.stringify({ tecnico_id: tecnicoId, tecnico_nombre: tecObj?.nombre, prioridad: nextPrioridad, fecha_programada: fechaProg || null, observacion: obsAsignacion || null }),
        bogotaDateTime
      );

      if (fechaProg && (actual.pdv_id || actual.equipo_id)) {
        try {
          db.prepare('DELETE FROM eventos_calendario WHERE titulo = ?').run(`Ticket ${id}`);
          const pdvId = actual.pdv_id || db.prepare('SELECT pdv_id FROM equipos WHERE id = ?').get(actual.equipo_id)?.pdv_id;
          if (pdvId) {
            const area_id = actual.prefijo === 'ST' ? 7 : 3;
            db.prepare(`
              INSERT INTO eventos_calendario (pdv_id, user_id, area_id, titulo, descripcion, fecha, hora_inicio, hora_fin, tipo_evento, estado)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(pdvId, tecnicoId, area_id, `Ticket ${id}`, `${actual.tipo_mantenimiento} - ${actual.descripcion}`, fechaProg, '08:00', '10:00', 'visita', 'programado');
          }
        } catch {}
      }

      try {
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: isReasign ? 'Reasignar' : 'Asignar',
          modulo: moduloLabel,
          descripcion: `${isReasign ? 'Reasignó' : 'Asignó'} ticket ${id} a ${tecObj?.nombre || '#' + tecnicoId}`,
          registro_afectado: id,
          datos_antes: { tecnico_id: actual.tecnico_id, estado: actual.estado },
          datos_despues: { tecnico_id: tecnicoId, estado: nextEstado, prioridad: nextPrioridad },
          request,
        });
      } catch {}

      return NextResponse.json({
        message: `Ticket ${id} ${isReasign ? 'reasignado' : 'asignado'} a ${tecObj?.nombre || 'técnico'}`,
      });
    }

    // ===== 2. MODIFICAR PRIORIDAD (SOLO ADMIN / JEFE) =====
    if (accion === 'cambiar_prioridad') {
      if (!esAdmin) {
        return NextResponse.json({ error: 'Solo el administrador puede modificar la prioridad.' }, { status: 403 });
      }
      const nextPrioridad = ['Baja', 'Media', 'Alta', 'Urgente'].includes(body.prioridad) ? body.prioridad : null;
      if (!nextPrioridad) {
        return NextResponse.json({ error: 'Prioridad inválida.' }, { status: 400 });
      }
      db.prepare('UPDATE mantenimientos SET prioridad = ?, fecha_actualizacion = ? WHERE id = ?').run(nextPrioridad, bogotaDateTime, id);
      db.prepare(`
        INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_anterior, estado_nuevo, detalles_cambio, created_at)
        VALUES (?, ?, 'PRIORIDAD', ?, ?, ?, ?)
      `).run(id, user.id, actual.estado, actual.estado, JSON.stringify({ prioridad_anterior: actual.prioridad, prioridad_nueva: nextPrioridad }), bogotaDateTime);
      return NextResponse.json({ message: `Prioridad actualizada a ${nextPrioridad}` });
    }

    // ===== 3. CAMBIAR ESTADO / ACTUALIZAR TRABAJO (TÉCNICO ASIGNADO O ADMIN) =====
    if (accion === 'cambiar_estado' || accion === 'iniciar' || accion === 'finalizar' || accion === 'aprobar') {
      if (!esAdmin && actual.tecnico_id !== user.id) {
        return NextResponse.json({ error: 'Solo el técnico asignado o el administrador pueden actualizar este ticket.' }, { status: 403 });
      }

      let nextEstado = body.estado;
      if (accion === 'iniciar') nextEstado = 'En proceso';
      if (accion === 'finalizar') nextEstado = 'Resuelto';
      if (accion === 'aprobar') nextEstado = 'Cerrado';

      if (!ESTADOS_VALIDOS.includes(nextEstado)) {
        return NextResponse.json({ error: 'Estado inválido.' }, { status: 400 });
      }

      if (!esAdmin && (nextEstado === 'Cerrado' || nextEstado === 'Pendiente' || nextEstado === 'Asignado')) {
        return NextResponse.json({ error: 'Solo el administrador puede cerrar o reabrir el ticket.' }, { status: 403 });
      }

      const solucion = body.solucion_aplicada !== undefined ? String(body.solucion_aplicada).trim() : (actual.solucion_aplicada || '');
      const observacion = body.observaciones !== undefined ? String(body.observaciones).trim() : '';

      if (nextEstado === 'Resuelto' && !solucion) {
        return NextResponse.json({ error: 'Debes describir la solución aplicada para marcar el ticket como Resuelto.' }, { status: 400 });
      }

      let evidenciasFinales = [];
      try {
        evidenciasFinales = actual.evidencias ? JSON.parse(actual.evidencias) : [];
      } catch {}
      if (fileUrls.length > 0) {
        evidenciasFinales = [...evidenciasFinales, ...fileUrls];
      }

      const fechaInicio =
        nextEstado === 'En proceso' && !actual.fecha_inicio_ejecucion
          ? bogotaDateTime
          : actual.fecha_inicio_ejecucion;
      const fechaFin =
        nextEstado === 'Resuelto' || nextEstado === 'Cerrado'
          ? (actual.fecha_real_finalizacion || bogotaDateTime)
          : actual.fecha_real_finalizacion;

      const obsFinal = observacion
        ? (actual.observaciones ? `${actual.observaciones}\n[${bogotaDateTime} · ${user.nombre}]: ${observacion}` : `[${bogotaDateTime} · ${user.nombre}]: ${observacion}`)
        : actual.observaciones;

      db.prepare(`
        UPDATE mantenimientos
        SET estado = ?,
            solucion_aplicada = ?,
            observaciones = ?,
            evidencias = ?,
            fecha_inicio_ejecucion = ?,
            fecha_real_finalizacion = ?,
            fecha_aprobacion = CASE WHEN ? = 'Cerrado' THEN ? ELSE fecha_aprobacion END,
            fecha_actualizacion = ?
        WHERE id = ?
      `).run(
        nextEstado,
        solucion || null,
        obsFinal || null,
        JSON.stringify(evidenciasFinales),
        fechaInicio || null,
        fechaFin || null,
        nextEstado,
        bogotaDateTime,
        bogotaDateTime,
        id
      );

      db.prepare(`
        INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_anterior, estado_nuevo, detalles_cambio, created_at)
        VALUES (?, ?, 'CAMBIO_ESTADO', ?, ?, ?, ?)
      `).run(
        id,
        user.id,
        actual.estado,
        nextEstado,
        JSON.stringify({
          observacion: observacion || null,
          solucion_aplicada: nextEstado === 'Resuelto' ? solucion : null,
          nuevas_fotos: fileUrls.length,
        }),
        bogotaDateTime
      );

      try {
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: moduloLabel,
          descripcion: `Actualizó ticket ${id} de "${actual.estado}" a "${nextEstado}"`,
          registro_afectado: id,
          datos_antes: { estado: actual.estado },
          datos_despues: { estado: nextEstado, solucion_aplicada: solucion || null },
          request,
        });
      } catch {}

      return NextResponse.json({ message: `Ticket ${id} actualizado a "${nextEstado}"` });
    }

    return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/mantenimientos/[id] error:', error);
    return NextResponse.json({ error: 'Error del servidor: ' + error.message }, { status: 500 });
  }
}
