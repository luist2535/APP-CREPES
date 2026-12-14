import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission, hasActionPermission } from '@/lib/auth';
import { sendNotificationEmail } from '@/lib/email';

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'solicitudes', db)) {
      return NextResponse.json({ error: 'No tienes permiso para acceder a Solicitudes' }, { status: 403 });
    }
    const rolId = parseInt(user.rol_id);

    // Fetch pdv_id directly from database for session robustness
    const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
    const activePdvId = dbUser ? dbUser.pdv_id : null;

    let query = `
      SELECT s.*, p.nombre as pdv_nombre, a.nombre as area_nombre, u.nombre as creador_nombre,
             m.estado as mantenimiento_estado
      FROM solicitudes_visita s
      JOIN pdv p ON s.pdv_id = p.id
      JOIN areas a ON s.area_id = a.id
      JOIN users u ON s.user_id = u.id
      LEFT JOIN mantenimientos m ON s.mantenimiento_id = m.id
    `;
    const params = [];

    if (rolId === 17) {
      // PDV Account: only see their own requests
      query += ` WHERE s.pdv_id = ?`;
      params.push(activePdvId);
    } else if (rolId === 4 || rolId === 12) {
      // Mantenimiento: see Maintenance requests
      query += ` WHERE s.area_id = 3`;
    } else if (rolId === 9 || rolId === 16) {
      // Sistemas: see Systems requests
      query += ` WHERE s.area_id = 7`;
    }

    query += ` ORDER BY s.fecha_solicitud DESC`;

    const solicitudes = db.prepare(query).all(...params);
    return NextResponse.json({ solicitudes });
  } catch (error) {
    console.error('Error en GET api/solicitudes:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasActionPermission(user, 'solicitudes', 'crear', db)) {
      return NextResponse.json({ error: 'No tienes permiso para crear solicitudes' }, { status: 403 });
    }
    const body = await request.json();
    const { area_id, titulo, descripcion, urgencia } = body;

    if (!area_id || !titulo || !descripcion || !urgencia) {
      return NextResponse.json({ error: 'Todos los campos son obligatorios' }, { status: 400 });
    }

    const rolId = parseInt(user.rol_id);
    
    // Fetch pdv_id directly from the database for safety
    const dbUser = db.prepare('SELECT pdv_id FROM users WHERE id = ?').get(user.id);
    let pdv_id = dbUser ? dbUser.pdv_id : null;

    // If Admin/Coordinator creates a request, they can specify pdv_id in body
    if (rolId === 1 || rolId === 2) {
      pdv_id = body.pdv_id || pdv_id;
    }

    if (!pdv_id) {
      return NextResponse.json({ error: 'El usuario no tiene un Punto de Venta asignado.' }, { status: 400 });
    }

    // Insert request
    const stmt = db.prepare(`
      INSERT INTO solicitudes_visita (pdv_id, user_id, area_id, titulo, descripcion, urgencia, estado)
      VALUES (?, ?, ?, ?, ?, ?, 'pendiente')
    `);
    const result = stmt.run(pdv_id, user.id, parseInt(area_id), titulo, descripcion, urgencia);
    const solicitudId = result.lastInsertRowid;

    // Fetch details for email notification
    const pdvInfo = db.prepare("SELECT nombre FROM pdv WHERE id = ?").get(pdv_id);
    const areaInfo = db.prepare("SELECT nombre FROM areas WHERE id = ?").get(parseInt(area_id));

    // Find Jefe of that area to send email
    let jefeRolId = null;
    if (parseInt(area_id) === 3) jefeRolId = 4; // Mantenimiento -> Supervisor Mantenimiento
    if (parseInt(area_id) === 7) jefeRolId = 9; // Sistemas -> Jefe Sistemas

    if (jefeRolId) {
      try {
        const jefes = db.prepare('SELECT id, nombre, email, recibir_correos FROM users WHERE rol_id = ? AND activo = 1').all(jefeRolId);
        for (const j of jefes) {
          if (j.email && j.recibir_correos !== 0) {
            sendNotificationEmail({
              to: j.email,
              subject: `🚨 Nueva solicitud de soporte (${areaInfo?.nombre || 'Técnico'}) — ${pdvInfo?.nombre || 'PDV'}`,
              html: `
                <div style="font-family:sans-serif;color:#2C1810;max-width:560px">
                  <h2 style="color:#3D2314;margin-bottom:8px">🚨 Nueva Solicitud de Soporte Técnico</h2>
                  <p>Hola <strong>${j.nombre}</strong>, el Punto de Venta <strong>${pdvInfo?.nombre || 'PDV'}</strong> ha registrado una solicitud:</p>
                  <div style="background:#FAF6F0;border:1px solid #E5D8CC;border-radius:10px;padding:14px;margin:14px 0">
                    <p style="margin:4px 0"><strong>🗂️ Área:</strong> ${areaInfo?.nombre || ''}</p>
                    <p style="margin:4px 0"><strong>📌 Título:</strong> ${titulo}</p>
                    <p style="margin:4px 0"><strong>⚡ Urgencia:</strong> ${urgencia}</p>
                    <p style="margin:4px 0"><strong>📝 Descripción:</strong> ${descripcion}</p>
                  </div>
                </div>
              `
            }).catch(() => {});
          }
        }
      } catch (e) {}
    }

    const ticketCode = 'TK-' + String(solicitudId).padStart(5, '0');
    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Solicitudes',
      descripcion: `Creó solicitud de soporte ${ticketCode} (${areaInfo?.nombre || 'Área'} · Urgencia: ${urgencia}): ${titulo}`,
      registro_afectado: ticketCode,
      datos_despues: { id: solicitudId, ticket: ticketCode, pdv: pdvInfo?.nombre, area: areaInfo?.nombre, titulo, urgencia, estado: 'pendiente' },
      request
    });
    return NextResponse.json({ success: true, message: `Solicitud registrada correctamente. Tu número de ticket es: ${ticketCode}`, id: solicitudId, ticket_code: ticketCode });
  } catch (error) {
    console.error('Error en POST api/solicitudes:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasActionPermission(user, 'solicitudes', 'gestionar', db)) {
      return NextResponse.json({ error: 'No tienes permiso para gestionar solicitudes' }, { status: 403 });
    }
    const body = await request.json();
    const { id, action } = body;

    if (!id || !action) {
      return NextResponse.json({ error: 'ID y acción son requeridos' }, { status: 400 });
    }

    if (action === 'convertir_ticket') {
      if (!hasPermission(user, 'mantenimiento', db)) {
        return NextResponse.json({ error: 'No autorizado para generar tickets técnicos' }, { status: 403 });
      }

      const sol = db.prepare(`
        SELECT s.*, p.nombre as pdv_nombre, a.nombre as area_nombre
        FROM solicitudes_visita s
        LEFT JOIN pdv p ON s.pdv_id = p.id
        LEFT JOIN areas a ON s.area_id = a.id
        WHERE s.id = ?
      `).get(parseInt(id));

      if (!sol) {
        return NextResponse.json({ error: 'Solicitud no encontrada' }, { status: 404 });
      }
      if (sol.mantenimiento_id) {
        return NextResponse.json({
          success: true,
          mantenimiento_id: sol.mantenimiento_id,
          message: `Esta solicitud ya está vinculada al ticket ${sol.mantenimiento_id}`
        });
      }

      const tkCode = 'TK-' + String(sol.id).padStart(5, '0');
      const isSistemas = parseInt(sol.area_id) === 7 || (sol.area_nombre || '').toLowerCase().includes('sistema');
      const prefijo = isSistemas ? 'ST' : 'MT';
      const areaRegistro = isSistemas ? 'Sistemas' : 'Mantenimiento';
      const prioridad = sol.urgencia === 'urgente' ? 'Alta' : 'Media';
      const fechaHoy = new Date().toISOString().split('T')[0];

      let createdTicketId = '';
      const convertTx = db.transaction(() => {
        const rowCorr = db.prepare('SELECT ultimo_numero FROM mantenimientos_correlativos WHERE prefijo = ?').get(prefijo);
        const siguiente = (rowCorr ? rowCorr.ultimo_numero : 1000) + 1;
        if (rowCorr) {
          db.prepare('UPDATE mantenimientos_correlativos SET ultimo_numero = ? WHERE prefijo = ?').run(siguiente, prefijo);
        } else {
          db.prepare('INSERT INTO mantenimientos_correlativos (prefijo, ultimo_numero) VALUES (?, ?)').run(prefijo, siguiente);
        }
        createdTicketId = `${prefijo}-${siguiente}`;

        db.prepare(`
          INSERT INTO mantenimientos (
            id, prefijo, numero_correlativo, tipo_mantenimiento, area_registro,
            area_hallazgo, equipo_id, pdv_id, descripcion, fecha_evidencia, prioridad,
            observaciones, user_id_registro, evidencias
          ) VALUES (?, ?, ?, 'Correctivo', ?, ?, NULL, ?, ?, ?, ?, ?, ?, '[]')
        `).run(
          createdTicketId,
          prefijo,
          siguiente,
          areaRegistro,
          sol.pdv_nombre || 'Punto de Venta',
          sol.pdv_id,
          `[${tkCode}] ${sol.titulo} — ${sol.descripcion}`,
          fechaHoy,
          prioridad,
          `Generado en 1 clic desde Solicitud de Soporte ${tkCode}`,
          user.id
        );

        db.prepare(`
          INSERT INTO historial_mantenimientos (mantenimiento_id, user_id, accion, estado_nuevo, detalles_cambio)
          VALUES (?, ?, 'CREACION', 'Pendiente', ?)
        `).run(createdTicketId, user.id, JSON.stringify({ origen_solicitud: tkCode, prioridad }));

        db.prepare(`
          UPDATE solicitudes_visita
          SET estado = 'programada', mantenimiento_id = ?
          WHERE id = ?
        `).run(createdTicketId, sol.id);
      });
      convertTx();

      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: areaRegistro,
        descripcion: `Convirtió la solicitud ${tkCode} (${sol.pdv_nombre || 'PDV'}) en orden técnica ${createdTicketId}: ${sol.titulo}`,
        registro_afectado: createdTicketId,
        datos_antes: { solicitud: tkCode, estado_solicitud: sol.estado },
        datos_despues: { solicitud: tkCode, ticket_generado: createdTicketId, area: areaRegistro, prioridad, estado_solicitud: 'programada' },
        request
      });

      return NextResponse.json({
        success: true,
        mantenimiento_id: createdTicketId,
        message: `¡Orden ${createdTicketId} creada y vinculada exitosamente a ${tkCode}!`
      });
    }

    if (action === 'rechazar') {
      const prevSol = db.prepare('SELECT id, titulo, estado, urgencia FROM solicitudes_visita WHERE id = ?').get(parseInt(id));
      db.prepare("UPDATE solicitudes_visita SET estado = 'rechazada' WHERE id = ?").run(parseInt(id));
      const ticketCode = 'TK-' + String(id).padStart(5, '0');
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Rechazar',
        modulo: 'Solicitudes',
        descripcion: `Rechazó la solicitud de soporte ${ticketCode}${prevSol?.titulo ? ` (${prevSol.titulo})` : ''}`,
        registro_afectado: ticketCode,
        datos_antes: prevSol ? { estado: prevSol.estado, titulo: prevSol.titulo } : null,
        datos_despues: { estado: 'rechazada' },
        request
      });
      return NextResponse.json({ success: true, message: 'Solicitud rechazada con éxito.' });
    }

    return NextResponse.json({ error: 'Acción no soportada' }, { status: 400 });
  } catch (error) {
    console.error('Error en PUT api/solicitudes:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    
    const db = getDb();
    if (!hasActionPermission(user, 'solicitudes', 'eliminar', db)) {
      return NextResponse.json({ error: 'No autorizado para eliminar solicitudes' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const idsStr = searchParams.get('ids');
    if (!idsStr) return NextResponse.json({ error: 'Faltan IDs' }, { status: 400 });
    
    const ids = idsStr.split(',').map(id => parseInt(id));
    const prevRows = db.prepare(`SELECT id, titulo, estado FROM solicitudes_visita WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    
    const stmt = db.prepare("DELETE FROM solicitudes_visita WHERE id = ?");
    const deleteTx = db.transaction((idsToDelete) => {
      for (const id of idsToDelete) {
        stmt.run(id);
      }
    });
    deleteTx(ids);

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Solicitudes',
      descripcion: `Eliminó ${ids.length} solicitud(es) de soporte: ${ids.map(i => 'TK-' + String(i).padStart(5, '0')).join(', ')}`,
      registro_afectado: ids.length === 1 ? 'TK-' + String(ids[0]).padStart(5, '0') : `TK-LOTE(${ids.length})`,
      datos_antes: { eliminadas: prevRows },
      request
    });
    
    return NextResponse.json({ success: true, message: 'Solicitudes eliminadas correctamente.' });
  } catch (error) {
    console.error('Error en DELETE api/solicitudes:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
