import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasActionPermission } from '@/lib/auth';
import { logAudit, buildChangeList, buildChangeSummary } from '@/lib/audit';

export const dynamic = 'force-dynamic';

function buildDiffSummary(db, antesStr, despuesStr) {
  if (!antesStr && !despuesStr) return '—';
  const list = buildChangeList(db, antesStr, despuesStr);
  if (list.length === 0) return '—';
  if (list[0].mode === 'diff') {
    const s = buildChangeSummary(list, 12);
    return s || 'Sin cambios en valores';
  }
  if (list[0].mode === 'before_only') {
    return 'Eliminado: ' + list.map(e => `${e.key}: "${e.antes}"`).join(' | ');
  }
  return list.map(e => `${e.key}: "${e.despues}"`).join(' | ');
}

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const db = getDb();
    const canExport = hasActionPermission(user, 'auditoria', 'exportar', db);
    if (!canExport) {
      return NextResponse.json({ error: 'Tu cargo no tiene permiso para exportar la bitácora' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const accion = (searchParams.get('accion') || '').trim();
    const modulo = (searchParams.get('modulo') || '').trim();
    const usuario = (searchParams.get('usuario') || '').trim();
    const severidad = (searchParams.get('severidad') || '').trim();
    const fechaInicio = (searchParams.get('fecha_inicio') || '').trim();
    const fechaFin = (searchParams.get('fecha_fin') || '').trim();
    const quickFilter = (searchParams.get('quick_filter') || 'todos').trim();
    const includeArchived = searchParams.get('include_archived') === '1';

    const clauses = ['1=1'];
    const params = [];

    if (search) {
      const cleanNumeric = search.replace(/^(LOG-|ARC-)/i, '').replace(/^0+/, '');
      const like = `%${search}%`;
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
      params.push(like, like, like, like, like, like, like, cleanNumeric, cleanNumeric);
    }
    if (accion) { clauses.push('accion = ?'); params.push(accion); }
    if (modulo) { clauses.push('modulo = ?'); params.push(modulo); }
    if (usuario) { clauses.push('usuario = ?'); params.push(usuario); }
    if (severidad) { clauses.push("COALESCE(severidad, 'info') = ?"); params.push(severidad); }
    if (quickFilter === 'hoy') clauses.push("DATE(fecha) = DATE('now', 'localtime')");
    else if (quickFilter === 'criticos') clauses.push("(COALESCE(severidad, 'info') = 'critico' OR accion IN ('Eliminar', 'Rechazar', 'Login Fallido', 'DELETE USER', 'FORCE DELETE USER'))");
    else if (quickFilter === 'sistemas') clauses.push("(modulo IN ('Sistemas', 'Equipos', 'Actas de Entrega', 'Solicitudes', 'Roles y Permisos') OR registro_afectado LIKE 'ST-%' OR registro_afectado LIKE 'EQ-%' OR registro_afectado LIKE 'ACTA-%' OR registro_afectado LIKE 'TK-%' OR registro_afectado LIKE 'INC-%')");
    else if (quickFilter === 'mantenimiento') clauses.push("(modulo = 'Mantenimiento' OR registro_afectado LIKE 'MT-%')");
    else if (quickFilter === 'compras') clauses.push("(modulo = 'Órdenes de Compra' OR registro_afectado LIKE 'OC-%' OR registro_afectado LIKE 'PROV-%')");
    else if (quickFilter === 'auth') clauses.push("modulo = 'Autenticación'");
    else if (quickFilter === 'cambios') clauses.push('(datos_antes IS NOT NULL OR datos_despues IS NOT NULL)');

    if (fechaInicio) { clauses.push('DATE(fecha) >= DATE(?)'); params.push(fechaInicio); }
    if (fechaFin) { clauses.push('DATE(fecha) <= DATE(?)'); params.push(fechaFin); }

    const sourceTable = includeArchived
      ? `(
          SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, 0 as es_archivo FROM audit_logs
          UNION ALL
          SELECT id, usuario, rol, accion, modulo, descripcion, registro_afectado, ip, dispositivo, fecha, severidad, datos_antes, datos_despues, 1 as es_archivo FROM audit_logs_archive
        )`
      : 'audit_logs';

    const rows = db.prepare(`
      SELECT * FROM ${sourceTable}
      WHERE ${clauses.join(' AND ')}
      ORDER BY fecha DESC, id DESC
      LIMIT 10000
    `).all(...params);

    // Construir libro Excel corporativo
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Crepes & Waffles — Bitácora de Sistema';
    wb.created = new Date();

    // ══ HOJA 1: RESUMEN EJECUTIVO ══
    const wsResumen = wb.addWorksheet('Resumen Ejecutivo', {
      views: [{ showGridLines: false }]
    });

    wsResumen.mergeCells('B2:G2');
    const titleCell = wsResumen.getCell('B2');
    titleCell.value = 'CREPES & WAFFLES — BITÁCORA DE AUDITORÍA Y SEGURIDAD DEL SISTEMA';
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3D2314' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
    wsResumen.getRow(2).height = 32;

    wsResumen.mergeCells('B3:G3');
    const subCell = wsResumen.getCell('B3');
    subCell.value = `Generado por: ${user.nombre || 'Administrador'} · Fecha: ${new Date().toLocaleString('es-CO')} · Registros exportados: ${rows.length}`;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF4A2518' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF6F0' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'center' };
    wsResumen.getRow(3).height = 22;

    const critCount = rows.filter(r => (r.severidad || 'info') === 'critico').length;
    const warnCount = rows.filter(r => (r.severidad || 'info') === 'advertencia').length;
    const infoCount = rows.length - critCount - warnCount;
    const uniqueUsers = new Set(rows.map(r => r.usuario)).size;

    const kpiData = [
      ['Total Eventos Exportados', rows.length],
      ['Eventos Críticos', critCount],
      ['Advertencias / Seguridad', warnCount],
      ['Eventos Informativos', infoCount],
      ['Usuarios Involucrados', uniqueUsers],
      ['Incluye Archivo Histórico', includeArchived ? 'Sí' : 'No']
    ];

    wsResumen.getCell('B5').value = 'INDICADOR';
    wsResumen.getCell('C5').value = 'VALOR';
    ['B5', 'C5'].forEach(ref => {
      const c = wsResumen.getCell(ref);
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6B3A2A' } };
    });

    kpiData.forEach(([label, val], idx) => {
      const r = 6 + idx;
      wsResumen.getCell(`B${r}`).value = label;
      wsResumen.getCell(`C${r}`).value = val;
      wsResumen.getCell(`B${r}`).font = { bold: true, color: { argb: 'FF2C1810' } };
      wsResumen.getCell(`C${r}`).alignment = { horizontal: 'right' };
      ['B', 'C'].forEach(col => {
        wsResumen.getCell(`${col}${r}`).border = {
          bottom: { style: 'thin', color: { argb: 'FFE5D8CC' } }
        };
      });
    });

    // Resumen por módulo en columnas E-G
    const modCounts = {};
    for (const r of rows) {
      const m = r.modulo || 'Otros';
      if (!modCounts[m]) modCounts[m] = { total: 0, criticos: 0 };
      modCounts[m].total += 1;
      if ((r.severidad || 'info') === 'critico') modCounts[m].criticos += 1;
    }

    wsResumen.getCell('E5').value = 'MÓDULO';
    wsResumen.getCell('F5').value = 'EVENTOS';
    wsResumen.getCell('G5').value = 'CRÍTICOS';
    ['E5', 'F5', 'G5'].forEach(ref => {
      const c = wsResumen.getCell(ref);
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6B3A2A' } };
    });

    Object.entries(modCounts)
      .sort((a, b) => b[1].total - a[1].total)
      .forEach(([mod, stats], idx) => {
        const r = 6 + idx;
        wsResumen.getCell(`E${r}`).value = mod;
        wsResumen.getCell(`F${r}`).value = stats.total;
        wsResumen.getCell(`G${r}`).value = stats.criticos;
        if (stats.criticos > 0) {
          wsResumen.getCell(`G${r}`).font = { bold: true, color: { argb: 'FFB91C1C' } };
        }
      });

    wsResumen.columns = [
      { width: 4 },
      { width: 30 },
      { width: 16 },
      { width: 6 },
      { width: 26 },
      { width: 14 },
      { width: 14 }
    ];

    // ══ HOJA 2: BITÁCORA DETALLADA ══
    const ws = wb.addWorksheet('Bitácora Detallada', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });

    ws.columns = [
      { header: 'ID LOG', key: 'id', width: 13 },
      { header: 'FECHA Y HORA', key: 'fecha', width: 21 },
      { header: 'SEVERIDAD', key: 'severidad', width: 14 },
      { header: 'USUARIO', key: 'usuario', width: 24 },
      { header: 'ROL', key: 'rol', width: 22 },
      { header: 'MÓDULO', key: 'modulo', width: 18 },
      { header: 'ACCIÓN', key: 'accion', width: 16 },
      { header: 'REGISTRO AFECTADO', key: 'registro', width: 18 },
      { header: 'DESCRIPCIÓN DEL EVENTO', key: 'descripcion', width: 52 },
      { header: 'CAMBIOS (ANTES → DESPUÉS)', key: 'cambios', width: 48 },
      { header: 'DIRECCIÓN IP', key: 'ip', width: 16 },
      { header: 'DISPOSITIVO / NAVEGADOR', key: 'dispositivo', width: 22 }
    ];

    const headerRow = ws.getRow(1);
    headerRow.height = 26;
    headerRow.eachCell(cell => {
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3D2314' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    rows.forEach(r => {
      const sev = (r.severidad || 'info').toUpperCase();
      const prefix = r.es_archivo ? 'ARC-' : 'LOG-';
      const row = ws.addRow({
        id: prefix + String(r.id).padStart(4, '0'),
        fecha: r.fecha || '',
        severidad: sev,
        usuario: (r.usuario || 'Sistema').replace(/\|/g, '').trim(),
        rol: r.rol || '—',
        modulo: r.modulo || '—',
        accion: r.accion || '—',
        registro: r.registro_afectado || '—',
        descripcion: r.descripcion || '',
        cambios: buildDiffSummary(db, r.datos_antes, r.datos_despues),
        ip: r.ip || '—',
        dispositivo: r.dispositivo || '—'
      });

      const sevCell = row.getCell('severidad');
      if (sev === 'CRITICO') {
        sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        sevCell.font = { bold: true, color: { argb: 'FFB91C1C' } };
      } else if (sev === 'ADVERTENCIA') {
        sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        sevCell.font = { bold: true, color: { argb: 'FF92400E' } };
      } else {
        sevCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF5EF' } };
        sevCell.font = { bold: true, color: { argb: 'FF6B3A2A' } };
      }
      sevCell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    ws.autoFilter = {
      from: 'A1',
      to: 'L1'
    };

    const buffer = await wb.xlsx.writeBuffer();

    logAudit({
      user,
      accion: 'Exportar',
      modulo: 'Bitácora',
      severidad: 'advertencia',
      descripcion: `Exportó reporte Excel (.xlsx) de Bitácora de Auditoría (${rows.length} eventos)`,
      registro_afectado: 'EXP-BITACORA',
      request
    });

    const dateStr = new Date().toISOString().split('T')[0];
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Bitacora_Sistemas_Crepes_${dateStr}.xlsx"`
      }
    });
  } catch (error) {
    console.error('Error exporting audit Excel:', error);
    return NextResponse.json({ error: 'Error al generar reporte Excel de bitácora' }, { status: 500 });
  }
}
