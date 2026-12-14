import { NextResponse } from 'next/server';

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const ciudadId = searchParams.get('ciudad_id');
    
    let query = `
      SELECT p.*, e.nombre as estado_nombre, e.color as estado_color, e.icono as estado_icono,
             c.nombre as ciudad_nombre
      FROM pdv p
      LEFT JOIN estados_pdv e ON p.estado_id = e.id
      LEFT JOIN ciudades c ON p.ciudad_id = c.id
      WHERE p.activo = 1
    `;
    const { getUserAssignedCityId } = require('@/lib/auth');
    const assignedCityId = getUserAssignedCityId(user, db);
    const params = [];
    
    if (assignedCityId) {
      query += ' AND p.ciudad_id = ?';
      params.push(assignedCityId);
    } else if (ciudadId) {
      query += ' AND p.ciudad_id = ?';
      params.push(ciudadId);
    }
    
    query += ' ORDER BY c.nombre, p.nombre';
    
    const pdvs = db.prepare(query).all(...params);
    let ciudadesQuery = 'SELECT * FROM ciudades WHERE activa = 1';
    const ciudadesParams = [];
    if (assignedCityId) {
      ciudadesQuery += ' AND id = ?';
      ciudadesParams.push(assignedCityId);
    }
    ciudadesQuery += ' ORDER BY nombre';
    const ciudades = db.prepare(ciudadesQuery).all(...ciudadesParams);
    const estados = db.prepare('SELECT * FROM estados_pdv WHERE activo = 1').all();
    
    return NextResponse.json({ pdvs, ciudades, estados });
  } catch (error) {
    console.error('PDV error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { getUserFromRequest, hasPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    
    const { pdv_id, estado_id, observacion } = await request.json();
    
    if (!pdv_id || !estado_id) {
      return NextResponse.json({ error: 'PDV y estado son requeridos' }, { status: 400 });
    }
    
    const db = getDb();
    if (!hasPermission(user, 'territorial', db)) {
      return NextResponse.json({ error: 'No tienes permisos para cambiar el estado territorial de un PDV' }, { status: 403 });
    }
    const pdv = db.prepare('SELECT * FROM pdv WHERE id = ?').get(pdv_id);
    
    if (!pdv) {
      return NextResponse.json({ error: 'PDV no encontrado' }, { status: 404 });
    }
    
    const now = new Date();
    const fecha = now.toISOString().split('T')[0];
    const hora = now.toTimeString().split(' ')[0];
    
    // Registrar cambio en historial
    db.prepare(`
      INSERT INTO historial_estados (pdv_id, estado_anterior_id, estado_nuevo_id, user_id, fecha, hora, observacion)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(pdv_id, pdv.estado_id, estado_id, user.id, fecha, hora, observacion || null);
    
    // Actualizar estado del PDV
    db.prepare('UPDATE pdv SET estado_id = ? WHERE id = ?').run(estado_id, pdv_id);
    
    const updatedPdv = db.prepare(`
      SELECT p.*, e.nombre as estado_nombre, e.color as estado_color, e.icono as estado_icono,
             c.nombre as ciudad_nombre
      FROM pdv p
      LEFT JOIN estados_pdv e ON p.estado_id = e.id
      LEFT JOIN ciudades c ON p.ciudad_id = c.id
      WHERE p.id = ?
    `).get(pdv_id);
    
    const prevEstado = db.prepare('SELECT nombre FROM estados_pdv WHERE id = ?').get(pdv.estado_id);
    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Territorial',
      descripcion: `Cambió estado del PDV "${pdv.nombre}" de "${prevEstado?.nombre || pdv.estado_id}" a "${updatedPdv?.estado_nombre || estado_id}"`,
      registro_afectado: `PDV-${pdv_id}`,
      datos_antes: { pdv: pdv.nombre, estado: prevEstado?.nombre || pdv.estado_id },
      datos_despues: { pdv: pdv.nombre, estado: updatedPdv?.estado_nombre || estado_id, observacion: observacion || null },
      request
    });
    
    return NextResponse.json({ pdv: updatedPdv, message: 'Estado actualizado correctamente' });
  } catch (error) {
    console.error('PDV update error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
