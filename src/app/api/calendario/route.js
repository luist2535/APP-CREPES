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

// Roles that can override schedule conflicts (Admin + all area chiefs)
const OVERRIDE_ROLES = [1, 2, 3, 4, 5, 6, 7, 9]; // Admin + Coordinador + Jefes de área + Jefe Sistemas

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { syncNetlifyReservas } = require('@/lib/calendarioSync');
    try {
      await syncNetlifyReservas(db, user.id);
    } catch { /* no bloqueante */ }

    const { searchParams } = new URL(request.url);
    const pdvId = searchParams.get('pdv_id');
    const fecha = searchParams.get('fecha'); // Format: YYYY-MM-DD

    let query = `
      SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre, u.nombre as usuario_nombre,
             a.nombre as area_nombre, a.color as area_color
      FROM eventos_calendario e
      JOIN pdv p ON e.pdv_id = p.id
      JOIN ciudades c ON p.ciudad_id = c.id
      JOIN users u ON e.user_id = u.id
      LEFT JOIN areas a ON e.area_id = a.id
      WHERE e.estado != 'cancelado'
    `;
    const params = [];

    // No area filtering: all roles should see all visits on the calendar to avoid overlap conflicts
    // However, if the user is a PDV (Rol 17), they must ONLY see events for their store AND NEVER see surprise Calidad visits (area_id = 4)
    const { getUserAssignedCityId } = require('@/lib/auth');
    const assignedCityId = getUserAssignedCityId(user, db);

    const rolInt = parseInt(user.rol_id);
    if (rolInt === 17) {
      const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
      const activePdvId = dbUser ? dbUser.pdv_id : null;
      query += " AND ((e.pdv_id = ? AND e.area_id != 4) OR e.tipo_evento = 'sala_juntas')";
      params.push(activePdvId);
    } else {
      if (assignedCityId) {
        query += " AND (p.ciudad_id = ? OR e.tipo_evento = 'sala_juntas')";
        params.push(assignedCityId);
      }
      if (pdvId) {
        query += ' AND e.pdv_id = ?';
        params.push(pdvId);
      }
    }

    if (fecha) {
      query += ' AND e.fecha = ?';
      params.push(fecha);
    }

    query += ' ORDER BY e.fecha ASC, e.hora_inicio ASC';

    const eventos = db.prepare(query).all(...params);
    return NextResponse.json({ eventos });
  } catch (error) {
    console.error('Calendar GET error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { getUserFromRequest, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { sendNotificationEmail } = require('@/lib/email');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const rolInt = parseInt(user.rol_id);
    const db = getDb();
    const body = await request.json();
    const {
      pdv_id, titulo, descripcion, fecha, hora_inicio, hora_fin,
      tipo_evento, area_id, tipo_visita_id, plantilla_id,
      solicitud_id, campos_personalizados,
      override_justificacion, // provided when a chief confirms a conflict override
      categoria_id,
      notificar_email
    } = body;

    const { SALA_JUNTAS_PDV_ID, pushLocalSlotsToNetlify } = require('@/lib/calendarioSync');
    const isSalaJuntas = parseInt(pdv_id) === SALA_JUNTAS_PDV_ID || tipo_evento === 'sala_juntas';

    if (!isSalaJuntas && !hasActionPermission(user, 'calendario', 'programar_visita', db)) {
      return NextResponse.json(
        { error: 'Tu cargo no tiene permiso para programar Visitas Operativas (solo Calidad o Administración).' },
        { status: 403 }
      );
    }

    if (isSalaJuntas && !hasActionPermission(user, 'calendario', 'reservar_sala', db)) {
      return NextResponse.json(
        { error: 'Tu cargo no tiene permiso para reservar la Sala de Juntas.' },
        { status: 403 }
      );
    }

    if (!pdv_id || !titulo || !fecha || !hora_inicio || !hora_fin || !area_id) {
      return NextResponse.json(
        { error: 'PDV, título, fecha, hora de inicio/fin y área son requeridos' },
        { status: 400 }
      );
    }

    // Time validations (6:00 AM to 11:59 PM)
    if (hora_inicio < '06:00' || hora_inicio > '23:59' || hora_fin < '06:00' || hora_fin > '23:59') {
      return NextResponse.json(
        { error: 'El horario de visitas debe ser entre las 06:00 a.m. y las 11:59 p.m.' },
        { status: 400 }
      );
    }

    if (hora_inicio >= hora_fin) {
      return NextResponse.json(
        { error: 'La hora de inicio debe ser anterior a la hora de fin' },
        { status: 400 }
      );
    }

    const canOverride = OVERRIDE_ROLES.includes(rolInt);

    // Check for schedule conflicts (Sala de Juntas incluye margen de 1 hora después de cada reserva)
    let conflict = null;
    if (isSalaJuntas) {
      const toMin = (hhmm) => {
        const [h, m] = String(hhmm || '00:00').split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const sameDay = db.prepare(`
        SELECT e.*, u.nombre as usuario_nombre
        FROM eventos_calendario e
        JOIN users u ON e.user_id = u.id
        WHERE e.pdv_id = ?
          AND e.fecha = ?
          AND e.estado = 'programado'
      `).all(pdv_id, fecha);
      const reqStart = toMin(hora_inicio);
      const reqEndBuf = toMin(hora_fin) + 60;
      conflict = sameDay.find((ev) => reqStart < toMin(ev.hora_fin) + 60 && reqEndBuf > toMin(ev.hora_inicio)) || null;
    } else {
      conflict = db.prepare(`
        SELECT e.*, u.nombre as usuario_nombre
        FROM eventos_calendario e
        JOIN users u ON e.user_id = u.id
        WHERE e.pdv_id = ? 
          AND e.fecha = ? 
          AND e.estado = 'programado'
          AND e.hora_inicio < ? 
          AND e.hora_fin > ?
      `).get(pdv_id, fecha, hora_fin, hora_inicio);
    }

    if (conflict) {
      // If the user can override conflicts (chief / admin) and provided a justification, allow it
      if (canOverride && override_justificacion) {
        // Allow with justification - will be saved below
      } else if (canOverride && !override_justificacion) {
        // Chief detected conflict but hasn't confirmed yet - send conflict info back to frontend
        return NextResponse.json({
          conflicto: true,
          evento_conflicto: {
            titulo: conflict.titulo,
            usuario_nombre: conflict.usuario_nombre,
            hora_inicio: conflict.hora_inicio,
            hora_fin: conflict.hora_fin
          },
          message: `Conflicto de horario detectado: El PDV ya tiene programado "${conflict.titulo}" de ${conflict.hora_inicio} a ${conflict.hora_fin}. Como Jefe de Área, puedes autorizar esta excepción proporcionando una justificación.`
        }, { status: 409 });
      } else {
        // Regular user - block completely
        return NextResponse.json({
          error: `Conflicto de horario: El PDV ya tiene programado el evento "${conflict.titulo}" por ${conflict.usuario_nombre} de ${conflict.hora_inicio} a ${conflict.hora_fin}. Solo un Jefe de Área o el Administrador puede autorizar visitas en este horario.`
        }, { status: 409 });
      }
    }

    // Outlook Sync placeholder integration
    const outlook_id = `mock-outlook-event-${Date.now()}`;

    // Get automatically assigned Auxiliar for this area
    const getAuxiliarRolIdForArea = (aId) => {
      const area = parseInt(aId);
      if (area === 1) return 10; // Operaciones -> Auxiliar de Operaciones
      if (area === 2) return 11; // SST -> Auxiliar SST
      if (area === 3) return 12; // Mantenimiento -> Auxiliar de Mantenimiento
      if (area === 4) return 13; // Calidad -> Auxiliar de Calidad
      if (area === 5) return 14; // DRH -> Auxiliar DRH
      if (area === 6) return 15; // Formación -> Auxiliar Formación
      if (area === 7) return 16; // Sistemas -> Auxiliar de Sistemas
      return null;
    };

    const auxRolId = getAuxiliarRolIdForArea(area_id);
    let responsableId = null;
    let responsableUser = null;
    if (auxRolId) {
      if (parseInt(user.rol_id) === auxRolId) {
        responsableUser = db.prepare('SELECT id, nombre, email FROM users WHERE id = ?').get(user.id);
      } else {
        responsableUser = db.prepare('SELECT id, nombre, email FROM users WHERE rol_id = ? AND activo = 1 LIMIT 1').get(auxRolId);
      }

      if (responsableUser) {
        responsableId = responsableUser.id;
      }
    }

    // Get PDV and area info for email
    const effectivePdvId = isSalaJuntas ? SALA_JUNTAS_PDV_ID : pdv_id;
    const pdvInfo = db.prepare('SELECT p.nombre as pdv_nombre, c.nombre as ciudad_nombre FROM pdv p JOIN ciudades c ON p.ciudad_id = c.id WHERE p.id = ?').get(effectivePdvId);
    const areaInfo = db.prepare('SELECT nombre FROM areas WHERE id = ?').get(parseInt(area_id));

    const salaCode = isSalaJuntas ? `SALA-${Math.random().toString(36).substring(2, 6).toUpperCase()}` : null;
    const finalTitle = isSalaJuntas
      ? (titulo.startsWith('[Sala]') ? titulo : `[Sala] [${salaCode}] ${titulo}`)
      : titulo;

    const cleanNotifyEmail = typeof notificar_email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notificar_email.trim())
      ? notificar_email.trim()
      : '';
    const finalDesc = isSalaJuntas && cleanNotifyEmail
      ? `${descripcion ? descripcion + ' ' : ''}[Correo: ${cleanNotifyEmail}]`.trim()
      : (descripcion || '');

    const info = db.prepare(`
      INSERT INTO eventos_calendario (pdv_id, user_id, area_id, titulo, descripcion, fecha, hora_inicio, hora_fin, tipo_evento, outlook_id, override_justificacion)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(effectivePdvId, user.id, parseInt(area_id), finalTitle, finalDesc, fecha, hora_inicio, hora_fin, tipo_evento || 'visita', outlook_id, override_justificacion || null);

    const createdEventId = info.lastInsertRowid;

    // Automatically create a row in the visitas table in 'pendiente' state ONLY for operational visits (not Sala de Juntas)
    if (!isSalaJuntas) {
      db.prepare(`
        INSERT INTO visitas (pdv_id, user_id, area_id, tipo_visita_id, plantilla_id, fecha, hora_inicio, hora_fin, responsable_id, estado, observaciones, evento_id, campos_personalizados, categoria_id)
        VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'pendiente', ?, ?, ?, ?)
      `).run(
        parseInt(effectivePdvId),
        user.id,
        parseInt(area_id),
        tipo_visita_id ? parseInt(tipo_visita_id) : null,
        plantilla_id ? parseInt(plantilla_id) : null,
        fecha,
        responsableId,
        descripcion || '',
        createdEventId,
        campos_personalizados || null,
        categoria_id ? parseInt(categoria_id) : null
      );
    }

    // If this calendar event was scheduled from a PDV ticket request, mark the request as programmed
    if (solicitud_id) {
      db.prepare(`
        UPDATE solicitudes_visita 
        SET estado = 'programada', evento_id = ? 
        WHERE id = ?
      `).run(createdEventId, parseInt(solicitud_id));
    }

    const createdEvent = db.prepare(`
      SELECT e.*, p.nombre as pdv_nombre, c.nombre as ciudad_nombre, u.nombre as usuario_nombre,
             a.nombre as area_nombre, a.color as area_color
      FROM eventos_calendario e
      JOIN pdv p ON e.pdv_id = p.id
      JOIN ciudades c ON p.ciudad_id = c.id
      JOIN users u ON e.user_id = u.id
      LEFT JOIN areas a ON e.area_id = a.id
      WHERE e.id = ?
    `).get(createdEventId);

    // ==========================================
    // F1: Send email notification asynchronously
    // REGLA DE NEGOCIO: NUNCA notificar al Punto de Venta (PDV) cuando sea visita de Calidad (area_id = 4)
    // Sí notificar cuando sea de Mantenimiento (area_id = 3) o Sistemas (area_id = 7)
    // ==========================================
    let salaEmailSent = false;
    let salaNotifiedEmail = '';
    try {
      if (isSalaJuntas) {
        const requester = db.prepare('SELECT id, nombre, email FROM users WHERE id = ?').get(user.id);
        const fallbackEmail = requester?.email && !requester.email.endsWith('@crepesenpunto.com') ? requester.email : '';
        const targetEmail = cleanNotifyEmail || fallbackEmail;
        if (targetEmail) {
          salaNotifiedEmail = targetEmail;
          const toMin = (hhmm) => {
            const [h, m] = String(hhmm || '00:00').split(':').map(Number);
            return (h || 0) * 60 + (m || 0);
          };
          const endBuf = toMin(hora_fin) + 60;
          const bufStr = `${String(Math.floor(Math.min(1440, endBuf) / 60)).padStart(2, '0')}:${String(Math.min(1440, endBuf) % 60).padStart(2, '0')}`;
          salaEmailSent = await sendNotificationEmail({
            to: targetEmail,
            subject: `Reserva Sala de Juntas [${salaCode}] (${fecha} ${hora_inicio}-${hora_fin}): ${titulo}`,
            html: `
              <div style="font-family:Arial,sans-serif;color:#2C1810;max-width:580px;margin:0 auto;border:1px solid #E5D8CC;border-radius:12px;overflow:hidden;background:#FFFFFF;">
                <div style="background-color:#3D2314;padding:20px;text-align:center;color:#FFFFFF;">
                  <h2 style="margin:0;color:#E8DDD4;font-size:20px;">Reserva Confirmada - Sala de Juntas</h2>
                  <p style="margin:6px 0 0;font-size:13px;color:#D1C7BD;">Crepes en Punto - Oficinas Administrativas (Logika)</p>
                </div>
                <div style="padding:22px;font-size:14px;line-height:1.6;">
                  <p>Hola <strong>${requester?.nombre || user.nombre || 'Equipo'}</strong>,</p>
                  <p>Tu reserva de la <strong>Sala de Juntas</strong> ha quedado registrada desde Crepes en Punto y sincronizada con el calendario:</p>
                  <div style="background:#FEF3C7;border:1px dashed #B45309;border-radius:10px;padding:12px;text-align:center;margin:14px 0;">
                    <div style="font-size:12px;color:#92400E;text-transform:uppercase;font-weight:bold;">Código de Reserva</div>
                    <div style="font-size:22px;font-weight:bold;color:#3D2314;letter-spacing:2px;margin-top:2px;">${salaCode}</div>
                  </div>
                  <div style="background:#FAF6F0;border:1px solid #E5D8CC;border-radius:10px;padding:14px 16px;margin:14px 0;">
                    <p style="margin:4px 0;"><strong>Lugar:</strong> ${pdvInfo?.pdv_nombre || 'Oficinas Administrativas (Logika)'}</p>
                    <p style="margin:4px 0;"><strong>Reunión:</strong> ${titulo}</p>
                    <p style="margin:4px 0;"><strong>Fecha y Hora:</strong> ${fecha} de ${hora_inicio} a ${hora_fin}</p>
                    <p style="margin:4px 0;color:#7C2D12;"><strong>Margen automático (+1h):</strong> Bloqueada hasta las ${bufStr}</p>
                    ${descripcion ? `<p style="margin:4px 0;"><strong>Notas:</strong> ${descripcion}</p>` : ''}
                  </div>
                </div>
              </div>
            `
          });
        }
      } else {
        const areaInt = parseInt(area_id);
        // Notificar al técnico / auxiliar responsable asignado
        if (responsableUser && responsableUser.email) {
        sendNotificationEmail({
          to: responsableUser.email,
          subject: `📅 Nueva visita asignada (${areaInfo?.nombre || 'Operación'}): ${pdvInfo?.pdv_nombre || ''}`,
          html: `
            <div style="font-family:sans-serif;color:#2C1810;max-width:560px">
              <h2 style="color:#3D2314;margin-bottom:8px">📅 Nueva visita programada</h2>
              <p>Hola <strong>${responsableUser.nombre}</strong>, se te ha asignado una visita en el calendario:</p>
              <div style="background:#FAF6F0;border:1px solid #E5D8CC;border-radius:10px;padding:14px;margin:14px 0">
                <p style="margin:4px 0"><strong>📍 Punto de Venta:</strong> ${pdvInfo?.pdv_nombre || 'PDV'} (${pdvInfo?.ciudad_nombre || ''})</p>
                <p style="margin:4px 0"><strong>🗂️ Área:</strong> ${areaInfo?.nombre || ''}</p>
                <p style="margin:4px 0"><strong>📌 Título:</strong> ${titulo}</p>
                <p style="margin:4px 0"><strong>📅 Fecha y Hora:</strong> ${fecha} de ${hora_inicio} a ${hora_fin}</p>
                ${descripcion ? `<p style="margin:4px 0"><strong>📝 Descripción:</strong> ${descripcion}</p>` : ''}
              </div>
            </div>
          `
        }).catch(() => { });
      }

      // Notificar al usuario del Punto de Venta ÚNICAMENTE si es Mantenimiento (3) o Sistemas (7) — NUNCA Calidad (4)
      if (areaInt !== 4 && (areaInt === 3 || areaInt === 7)) {
        const pdvUsers = db.prepare('SELECT id, nombre, email FROM users WHERE pdv_id = ? AND rol_id = 17 AND activo = 1').all(parseInt(pdv_id));
        for (const pu of pdvUsers) {
          if (pu.email) {
            sendNotificationEmail({
              to: pu.email,
              subject: `🛠️ Visita de ${areaInfo?.nombre || 'Mantenimiento'} programada para tu PDV (${fecha})`,
              html: `
                <div style="font-family:sans-serif;color:#2C1810;max-width:560px">
                  <h2 style="color:#3D2314;margin-bottom:8px">🛠️ Visita Técnica Programada</h2>
                  <p>Hola <strong>${pu.nombre}</strong>, se ha programado una visita de <strong>${areaInfo?.nombre || 'Soporte'}</strong> en tu Punto de Venta:</p>
                  <div style="background:#FAF6F0;border:1px solid #E5D8CC;border-radius:10px;padding:14px;margin:14px 0">
                    <p style="margin:4px 0"><strong>📌 Motivo:</strong> ${titulo}</p>
                    <p style="margin:4px 0"><strong>📅 Fecha:</strong> ${fecha}</p>
                    <p style="margin:4px 0"><strong>⏰ Horario estimado:</strong> ${hora_inicio} a ${hora_fin}</p>
                    <p style="margin:4px 0"><strong>👷 Responsable:</strong> ${responsableUser?.nombre || user.nombre}</p>
                  </div>
                </div>
              `
            }).catch(() => { });
          }
        }
      }
      }
    } catch (mailErr) {
      console.warn('Error no bloqueante al enviar correo de calendario:', mailErr.message);
    }

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Calendario',
      severidad: override_justificacion ? 'advertencia' : 'info',
      descripcion: isSalaJuntas
        ? `Reservó Sala de Juntas (${salaCode}) "${titulo}" (${fecha} ${hora_inicio}-${hora_fin})`
        : `Programó visita "${titulo}" en ${pdvInfo?.pdv_nombre || 'PDV #' + pdv_id} (${fecha} ${hora_inicio}-${hora_fin})${override_justificacion ? ' [Excepción de conflicto autorizada]' : ''}`,
      registro_afectado: isSalaJuntas && salaCode ? salaCode : `CAL-${createdEventId}`,
      datos_despues: {
        id: createdEventId,
        tipo_evento: isSalaJuntas ? 'Sala de Juntas' : 'Visita Operativa',
        codigo_reserva: salaCode || null,
        pdv: pdvInfo?.pdv_nombre,
        area: areaInfo?.nombre,
        fecha,
        hora_inicio,
        hora_fin,
        responsable: responsableUser?.nombre || null,
        notificar_email: salaNotifiedEmail || null,
        override_justificacion: override_justificacion || null
      },
      request
    });

    let netlifySynced = false;
    if (isSalaJuntas) {
      try {
        const syncRes = await pushLocalSlotsToNetlify(db);
        netlifySynced = Boolean(syncRes && syncRes.ok);
      } catch { /* no bloqueante */ }
    }

    return NextResponse.json({
      evento: createdEvent,
      emailSent: salaEmailSent,
      notifiedEmail: salaNotifiedEmail || null,
      netlifySynced,
      message: isSalaJuntas
        ? (salaEmailSent
            ? `Sala de Juntas reservada, sincronizada con el link externo y confirmación enviada a ${salaNotifiedEmail}.`
            : 'Sala de Juntas reservada y sincronizada con el link externo.')
        : 'Visita programada exitosamente, asignada al Auxiliar correspondiente'
    });
  } catch (error) {
    console.error('Calendar POST error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { getUserFromRequest, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const motivo = searchParams.get('motivo') || 'Cancelada por el administrador';
    if (!id) return NextResponse.json({ error: 'ID de evento requerido' }, { status: 400 });

    const db = getDb();
    const evento = db.prepare('SELECT id, titulo, descripcion, pdv_id, fecha, hora_inicio, hora_fin, user_id, outlook_id, tipo_evento FROM eventos_calendario WHERE id = ?').get(id);
    if (!evento) return NextResponse.json({ error: 'Evento no encontrado' }, { status: 404 });

    const isOwner = parseInt(evento.user_id) === parseInt(user.id);
    if (!isOwner && !hasActionPermission(user, 'calendario', 'cancelar_eventos', db)) {
      return NextResponse.json({ error: 'Tu cargo no tiene permisos para cancelar o eliminar eventos de otros usuarios' }, { status: 403 });
    }

    const deleteTx = db.transaction(() => {
      const linkedVisits = db.prepare('SELECT id FROM visitas WHERE evento_id = ?').all(id);
      for (const lv of linkedVisits) {
        db.prepare('DELETE FROM evidencias WHERE visita_id = ?').run(lv.id);
        db.prepare('DELETE FROM historial_visitas WHERE visita_id = ?').run(lv.id);
        db.prepare('DELETE FROM historial_secciones_calidad WHERE visita_id = ?').run(lv.id);
        db.prepare('DELETE FROM visitas WHERE id = ?').run(lv.id);
      }
      db.prepare("UPDATE solicitudes_visita SET evento_id = NULL, estado = 'pendiente' WHERE evento_id = ?").run(id);
      db.prepare('DELETE FROM eventos_calendario WHERE id = ?').run(id);
    });
    deleteTx();

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Calendario',
      descripcion: `Eliminó evento de calendario "${evento.titulo || '#' + id}" (${evento.fecha})`,
      registro_afectado: `CAL-${id}`,
      datos_antes: evento,
      request
    });

    const { SALA_JUNTAS_PDV_ID, pushLocalSlotsToNetlify, cancelNetlifyReserva } = require('@/lib/calendarioSync');
    let cancelEmailSent = false;
    if (evento.outlook_id && String(evento.outlook_id).startsWith('netlify-')) {
      try {
        const netlifyId = String(evento.outlook_id).replace(/^netlify-/, '');
        const cRes = await cancelNetlifyReserva({ id: netlifyId, motivo });
        cancelEmailSent = Boolean(cRes && cRes.emailSent);
      } catch { /* no bloqueante */ }
    } else if (parseInt(evento.pdv_id) === SALA_JUNTAS_PDV_ID || evento.tipo_evento === 'sala_juntas') {
      // Enviar correo de cancelación también para reservas de Sala creadas desde la app local
      try {
        const { sendNotificationEmail } = require('@/lib/email');
        const m = String(evento.descripcion || '').match(/\[Correo:\s*([^\]]+)\]/i);
        const creator = db.prepare('SELECT nombre, email FROM users WHERE id = ?').get(evento.user_id);
        const fallback = creator?.email && !creator.email.endsWith('@crepesenpunto.com') ? creator.email : '';
        const targetEmail = (m && m[1]) ? m[1].trim() : fallback;
        if (targetEmail) {
          cancelEmailSent = await sendNotificationEmail({
            to: targetEmail,
            subject: `Reserva Cancelada - Sala de Juntas (${evento.fecha}): ${evento.titulo}`,
            html: `
              <div style="font-family:Arial,sans-serif;color:#2C1810;max-width:560px;margin:0 auto;border:1px solid #E5D8CC;border-radius:12px;overflow:hidden;background:#FFFFFF;">
                <div style="background-color:#7F1D1D;padding:18px;text-align:center;color:#FFFFFF;">
                  <h2 style="margin:0;font-size:19px;">Reserva Cancelada - Sala de Juntas</h2>
                </div>
                <div style="padding:20px;font-size:14px;line-height:1.6;">
                  <p>Tu reserva de la <strong>Sala de Juntas</strong> ha sido cancelada:</p>
                  <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:14px;margin:12px 0;">
                    <p style="margin:4px 0;"><strong>Evento:</strong> ${evento.titulo}</p>
                    <p style="margin:4px 0;"><strong>Fecha:</strong> ${evento.fecha} (${evento.hora_inicio} a ${evento.hora_fin || ''})</p>
                    <p style="margin:4px 0;"><strong>Motivo:</strong> ${motivo}</p>
                  </div>
                </div>
              </div>
            `,
          });
        }
      } catch { /* no bloqueante */ }
    }
    if (parseInt(evento.pdv_id) === SALA_JUNTAS_PDV_ID || evento.tipo_evento === 'sala_juntas') {
      try {
        await pushLocalSlotsToNetlify(db);
      } catch { /* no bloqueante */ }
    }

    return NextResponse.json({
      success: true,
      cancelEmailSent,
      message: cancelEmailSent
        ? 'Evento eliminado y se envió el correo de cancelación al solicitante.'
        : 'Evento eliminado exitosamente'
    });
  } catch (error) {
    console.error('Error al eliminar evento de calendario:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
