import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import Excel from 'exceljs';

// ============================================
// GET — List actas or get detail by ID
// ============================================
export async function GET(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Actas de Entrega' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const action = searchParams.get('action');

    // Detail by ID
    if (id) {
      const acta = db.prepare(`
        SELECT a.*, 
               u1.nombre as creador_nombre,
               u2.nombre as firmador_nombre
        FROM actas_entrega a
        LEFT JOIN users u1 ON a.creado_por = u1.id
        LEFT JOIN users u2 ON a.firmado_por = u2.id
        WHERE a.id = ?
      `).get(parseInt(id));

      if (!acta) {
        return NextResponse.json({ error: 'Acta no encontrada' }, { status: 404 });
      }

      // Parse equipos JSON
      try { acta.equipos_lista = JSON.parse(acta.equipos); } catch (e) { acta.equipos_lista = []; }

      // If download requested, generate Excel
      if (action === 'download') {
        if (!hasActionPermission(user, 'actas_entrega', 'exportar_excel', db)) {
          return NextResponse.json({ error: 'Tu cargo no tiene permiso para exportar Actas de Entrega a Excel.' }, { status: 403 });
        }
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Exportar',
          modulo: 'Actas de Entrega',
          descripcion: `Descargó Excel de Acta de Entrega #${acta.id} (Receptor: ${acta.quien_recibe})`,
          registro_afectado: `ACTA-${acta.id}`,
          request
        });
        return generateExcel(acta);
      }

      return NextResponse.json({ acta });
    }

    // List all actas
    const estado = searchParams.get('estado');
    let query = `
      SELECT a.id, a.fecha, a.quien_recibe, a.cedula_recibe, a.cargo, a.area, a.ciudad,
             a.tipo_ubicacion, a.estado, a.observaciones, a.nombre_entrega, a.cedula_entrega,
             a.remote_status, a.remote_url, a.remote_expires_at,
             CASE WHEN a.firma_recibe IS NOT NULL AND a.firma_recibe != '' THEN 1 ELSE 0 END as has_firma_recibe,
             a.remote_entrega_status, a.remote_entrega_url, a.remote_entrega_expires_at,
             CASE WHEN a.firma_entrega IS NOT NULL AND a.firma_entrega != '' THEN 1 ELSE 0 END as has_firma_entrega,
             a.created_at, a.updated_at, a.fecha_firma,
             u1.nombre as creador_nombre,
             u2.nombre as firmador_nombre
      FROM actas_entrega a
      LEFT JOIN users u1 ON a.creado_por = u1.id
      LEFT JOIN users u2 ON a.firmado_por = u2.id
    `;
    const params = [];
    if (estado) {
      query += ' WHERE a.estado = ?';
      params.push(estado);
    }
    query += ' ORDER BY a.created_at DESC';

    const actas = db.prepare(query).all(...params);

    // Count equipos for each acta
    actas.forEach(a => {
      try {
        const eqs = JSON.parse(a.equipos || '[]');
        // We don't have full equipos in list query, but we can add count if needed
      } catch (e) {}
    });

    return NextResponse.json({ actas });
  } catch (error) {
    console.error('Acta Entrega GET error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

// ============================================
// POST — Create new acta (Jefe saves it)
// ============================================
export async function POST(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db) || !hasActionPermission(user, 'actas_entrega', 'crear', db)) {
      return NextResponse.json({ error: 'No tienes permisos para crear Actas de Entrega' }, { status: 403 });
    }
    const body = await request.json();

    const {
      fecha,
      quienRecibe,
      cedula,
      cargo,
      area,
      ciudad,
      tipoUbicacion,
      equipos,
      observaciones,
    } = body;

    if (!quienRecibe || !cedula) {
      return NextResponse.json({ error: 'Nombre y cédula del receptor son obligatorios' }, { status: 400 });
    }
    if (!equipos || equipos.length === 0) {
      return NextResponse.json({ error: 'Debe agregar al menos un equipo' }, { status: 400 });
    }

    const result = db.prepare(`
      INSERT INTO actas_entrega (fecha, quien_recibe, cedula_recibe, cargo, area, ciudad, tipo_ubicacion, equipos, observaciones, estado, creado_por)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?)
    `).run(
      fecha || new Date().toISOString().split('T')[0],
      quienRecibe,
      cedula,
      cargo || '',
      area || '',
      ciudad || '',
      tipoUbicacion || 'pdv',
      JSON.stringify(equipos.filter(eq => eq.descripcion && eq.descripcion.trim())),
      observaciones || '',
      user.id
    );

    const newActaId = Number(result.lastInsertRowid);
    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Actas de Entrega',
      descripcion: `Creó Acta de Entrega #${newActaId} para ${quienRecibe} (${ciudad || 'Sin ciudad'})`,
      registro_afectado: `ACTA-${newActaId}`,
      datos_despues: { id: newActaId, quien_recibe: quienRecibe, cedula, cargo, area, ciudad, cantidad_equipos: equipos.length },
      request
    });

    return NextResponse.json({ 
      message: 'Acta creada exitosamente',
      id: newActaId
    });
  } catch (error) {
    console.error('Acta Entrega POST error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

// ============================================
// PUT — Add signatures & mark as signed (Auxiliar)
// ============================================
export async function PUT(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db)) {
      return NextResponse.json({ error: 'No tienes permisos para firmar Actas de Entrega' }, { status: 403 });
    }
    const body = await request.json();

    const { id, nombreEntrega, cedulaEntrega, firmaEntrega, firmaRecibe } = body;

    if (!id) return NextResponse.json({ error: 'ID del acta requerido' }, { status: 400 });

    const acta = db.prepare('SELECT id, estado FROM actas_entrega WHERE id = ?').get(parseInt(id));
    if (!acta) return NextResponse.json({ error: 'Acta no encontrada' }, { status: 404 });

    db.prepare(`
      UPDATE actas_entrega 
      SET nombre_entrega = ?,
          cedula_entrega = ?,
          firma_entrega = ?,
          firma_recibe = ?,
          estado = 'firmada',
          fecha_firma = datetime('now', 'localtime'),
          firmado_por = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      nombreEntrega || '',
      cedulaEntrega || '',
      firmaEntrega || null,
      firmaRecibe || null,
      user.id,
      parseInt(id)
    );

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Aprobar',
      modulo: 'Actas de Entrega',
      descripcion: `Firmó digitalmente el Acta de Entrega #${id} (Entregado por: ${nombreEntrega || user.nombre})`,
      registro_afectado: `ACTA-${id}`,
      datos_antes: { estado: acta.estado },
      datos_despues: { estado: 'firmada', nombre_entrega: nombreEntrega || user.nombre },
      request
    });

    return NextResponse.json({ message: 'Acta firmada exitosamente' });
  } catch (error) {
    console.error('Acta Entrega PUT error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

// ============================================
// DELETE — Delete an acta
// ============================================
export async function DELETE(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Actas de Entrega' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });

    const prevActa = db.prepare('SELECT id, quien_recibe, cedula_recibe, ciudad, estado, creado_por FROM actas_entrega WHERE id = ?').get(parseInt(id));
    const canDeleteActa = prevActa?.creado_por === user.id || hasActionPermission(user, 'actas_entrega', 'eliminar', db);
    if (!canDeleteActa) {
      return NextResponse.json({ error: 'Tu cargo no tiene permisos para eliminar actas de entrega de otros usuarios' }, { status: 403 });
    }
    db.prepare('DELETE FROM actas_entrega WHERE id = ?').run(parseInt(id));

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Actas de Entrega',
      descripcion: `Eliminó el Acta de Entrega #${id}${prevActa ? ` (${prevActa.quien_recibe})` : ''}`,
      registro_afectado: `ACTA-${id}`,
      datos_antes: prevActa || { id: parseInt(id) },
      request
    });
    return NextResponse.json({ message: 'Acta eliminada' });
  } catch (error) {
    console.error('Acta Entrega DELETE error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

// ============================================
// EXCEL GENERATOR — Fixed signature placement
// ============================================
async function generateExcel(acta) {
  const templatePath = path.join(process.cwd(), 'public', 'templates', 'TEC-F-03.xlsx');
  if (!fs.existsSync(templatePath)) {
    return NextResponse.json({ error: 'Plantilla TEC-F-03.xlsx no encontrada' }, { status: 500 });
  }

  const wb = new Excel.Workbook();
  await wb.xlsx.readFile(templatePath);
  const ws = wb.worksheets[0];

  const equipos = acta.equipos_lista || [];

  // ---- HEADER DATA ----
  const fechaEntrega = acta.fecha ? new Date(acta.fecha + 'T12:00:00') : new Date();
  ws.getCell('C5').value = fechaEntrega;
  ws.getCell('C5').numFmt = 'DD/MM/YYYY';
  ws.getCell('H5').value = acta.cedula_recibe || '';

  ws.getCell('C6').value = (acta.quien_recibe || '').toUpperCase();
  ws.getCell('H6').value = (acta.cargo || '').toUpperCase();

  if (acta.tipo_ubicacion === 'oficinas') {
    ws.getCell('K6').value = 'OFICINAS ADM / LOG  : ___X___';
    ws.getCell('K7').value = 'PUNTOS DE VENTA   : _______';
  } else {
    ws.getCell('K6').value = 'OFICINAS ADM / LOG  : _______';
    ws.getCell('K7').value = 'PUNTOS DE VENTA   : ___X___';
  }

  ws.getCell('C7').value = (acta.area || '').toUpperCase();
  ws.getCell('H7').value = (acta.ciudad || '').toUpperCase();

  // ---- EQUIPMENT TABLE (Rows 12-25) ----
  const startRow = 12;
  const maxEquipos = 14;
  
  // Primero limpiamos TODAS las filas de equipos de la plantilla por si tienen datos quemados
  for (let i = 0; i < maxEquipos; i++) {
    const row = startRow + i;
    const colsToClear = ['B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T'];
    colsToClear.forEach(col => {
      ws.getCell(`${col}${row}`).value = '';
    });
  }

  const equiposList = equipos.slice(0, maxEquipos);

  equiposList.forEach((eq, i) => {
    const row = startRow + i;
    ws.getCell(`B${row}`).value = eq.descripcion || '';
    ws.getCell(`C${row}`).value = eq.tipo || '';
    ws.getCell(`D${row}`).value = eq.placa || '';
    ws.getCell(`E${row}`).value = eq.marca || '';
    ws.getCell(`F${row}`).value = eq.modelo || '';
    ws.getCell(`G${row}`).value = eq.serie || '';
    ws.getCell(`H${row}`).value = eq.placaMonitor || 'N/A';
    ws.getCell(`I${row}`).value = eq.serieMonitor || 'N/A';
    ws.getCell(`J${row}`).value = eq.nombrePC || 'N/A';
    ws.getCell(`K${row}`).value = eq.ipPC || 'N/A';

    if (eq.soW11) ws.getCell(`L${row}`).value = 'X';
    if (eq.soW10) ws.getCell(`M${row}`).value = 'X';
    if (eq.soW08) ws.getCell(`N${row}`).value = 'X';
    if (eq.antivirus) ws.getCell(`O${row}`).value = 'X';
    if (eq.anydesk) ws.getCell(`P${row}`).value = 'X';
    if (eq.aloha) ws.getCell(`Q${row}`).value = 'X';
    if (eq.erpSiesa) ws.getCell(`R${row}`).value = 'X';
    if (eq.office) ws.getCell(`S${row}`).value = 'X';
    if (eq.libreOffice) ws.getCell(`T${row}`).value = 'X';

    const dataCols = ['B','C','D','E','F','G','H','I','J','K'];
    dataCols.forEach(col => {
      const cell = ws.getCell(`${col}${row}`);
      cell.font = { name: 'Arial', size: 9 };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
  });

  // ---- OBSERVATIONS (Row 33) ----
  // Limpiar valor por defecto de la plantilla
  ws.getCell('B33').value = '';
  if (acta.observaciones) {
    ws.getCell('B33').value = acta.observaciones;
  }
  
  // Combinar celdas de la B a la T para que el texto tenga todo el ancho de la hoja
  try {
    ws.mergeCells('B33:T33');
  } catch (e) {
    console.log("Celdas de observaciones ya estaban combinadas o hubo un error menor.");
  }
  
  // Agrandar la fila de observaciones y permitir wrap text por si escriben mucho
  ws.getRow(33).height = 50;
  ws.getCell('B33').alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  // ---- SIGNATURES ----
  // Limpiar valores previos en la plantilla para estas filas
  for (let r = 41; r <= 43; r++) {
    for (let c = 2; c <= 12; c++) {
      ws.getCell(r, c).value = '';
    }
  }

  // Combinar celdas para el texto (usar desde col B para dar más ancho a nombres largos)
  try { ws.mergeCells('B41:E41'); } catch(e){}
  try { ws.mergeCells('B42:E42'); } catch(e){}
  try { ws.mergeCells('B43:E43'); } catch(e){}
  try { ws.mergeCells('H41:K41'); } catch(e){}
  try { ws.mergeCells('H42:K42'); } catch(e){}
  try { ws.mergeCells('H43:K43'); } catch(e){}

  // Textos y valores
  ws.getCell('B41').value = 'FIRMA QUIEN ENTREGA:';
  ws.getCell('B42').value = 'NOMBRE QUIEN ENTREGA: ' + (acta.nombre_entrega || '');
  ws.getCell('B43').value = 'NÚMERO DE CEDULA: ' + (acta.cedula_entrega || '');

  ws.getCell('H41').value = 'FIRMA QUIEN RECIBE:';
  ws.getCell('H42').value = 'NOMBRE QUIEN RECIBE: ' + (acta.quien_recibe || '');
  ws.getCell('H43').value = 'NÚMERO DE CEDULA: ' + (acta.cedula_recibe || '');

  // Aplicar estilos a las celdas combinadas (wrapText para que nunca se corte el nombre)
  ws.getRow(42).height = 24;
  [41, 42, 43].forEach(r => {
    ['B', 'H'].forEach(col => {
      const cell = ws.getCell(`${col}${r}`);
      cell.font = { name: 'Arial', size: r === 42 ? 9 : 10, bold: r === 41 };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: r === 42 };
    });
  });

  // Insert signature IMAGES
  // Quien Entrega: Centrada en el espacio en blanco a la derecha de B41:E43 (Cols F-G, índice ~5.45)
  if (acta.firma_entrega) {
    try {
      const base64Data = acta.firma_entrega.replace(/^data:image\/\w+;base64,/, '');
      const firmaBuffer = Buffer.from(base64Data, 'base64');
      const imageId = wb.addImage({
        buffer: firmaBuffer,
        extension: 'png',
      });
      ws.addImage(imageId, {
        tl: { col: 5.45, row: 39.3 },
        ext: { width: 145, height: 75 }
      });
    } catch (e) {
      console.error('Error inserting entrega signature:', e);
    }
  }

  // Quien Recibe: Centrada en el espacio en blanco a la derecha de H41:K43 (Cols L+, índice ~11.2)
  if (acta.firma_recibe) {
    try {
      const base64Data = acta.firma_recibe.replace(/^data:image\/\w+;base64,/, '');
      const firmaBuffer = Buffer.from(base64Data, 'base64');
      const imageId = wb.addImage({
        buffer: firmaBuffer,
        extension: 'png',
      });
      ws.addImage(imageId, {
        tl: { col: 11.2, row: 39.3 },
        ext: { width: 165, height: 75 }
      });
    } catch (e) {
      console.error('Error inserting recibe signature:', e);
    }
  }

  // Remove second sheet if exists
  if (wb.worksheets.length > 1) {
    wb.removeWorksheet(wb.worksheets[1].id);
  }

  // Generate buffer
  const buffer = await wb.xlsx.writeBuffer();

  const fechaStr = (acta.fecha || new Date().toISOString().split('T')[0]);
  const nombreLimpio = (acta.quien_recibe || 'entrega').replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ ]/g, '').replace(/\s+/g, '_').substring(0, 30);
  const filename = `Acta_Entrega_${nombreLimpio}_${fechaStr}.xlsx`;

  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
