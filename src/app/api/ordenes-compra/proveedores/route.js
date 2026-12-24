import { NextResponse } from 'next/server';

function cleanNitBase(nit) {
  if (!nit) return null;
  const noDv = String(nit).trim().split('-')[0].replace(/[^0-9]/g, '');
  return noDv.length >= 5 ? noDv : null;
}

export async function GET(request) {
  try {
    const { getUserFromRequest, hasPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Proveedores de Compras' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const sort = searchParams.get('sort') || 'ordenes'; // 'ordenes' | 'monto' | 'nombre' | 'reciente'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(300, Math.max(10, parseInt(searchParams.get('limit') || '60', 10)));
    const offset = (page - 1) * limit;

    let where = 'WHERE p.activo = 1';
    const params = [];
    if (q) {
      where += ` AND (
        p.nombre LIKE ? OR p.nit LIKE ? OR p.nit_limpio LIKE ?
        OR p.alias_busqueda LIKE ? OR p.telefono LIKE ? OR p.direccion LIKE ? OR p.contacto LIKE ?
      )`;
      const like = `%${q}%`;
      const qDigits = q.replace(/[^0-9]/g, '');
      params.push(like, like, qDigits ? `%${qDigits}%` : like, like, like, like, like);
    }

    let orderBy = 'ORDER BY p.total_ordenes DESC, p.nombre ASC';
    if (sort === 'monto') orderBy = 'ORDER BY p.monto_acumulado DESC, p.nombre ASC';
    else if (sort === 'nombre') orderBy = 'ORDER BY p.nombre ASC';
    else if (sort === 'reciente') orderBy = "ORDER BY COALESCE(p.ultima_compra, '') DESC, p.total_ordenes DESC";

    const total = db.prepare(`SELECT COUNT(*) as c FROM proveedores_oc p ${where}`).get(...params)?.c || 0;
    const proveedores = db.prepare(`
      SELECT p.*
      FROM proveedores_oc p
      ${where}
      ${orderBy}
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return NextResponse.json({
      proveedores,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error('Proveedores OC GET error:', error);
    return NextResponse.json({ error: 'Error interno al consultar proveedores' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db) || !hasActionPermission(user, 'ordenes_compra', 'gestionar_proveedores', db)) {
      return NextResponse.json({ error: 'No tienes permisos para crear proveedores' }, { status: 403 });
    }

    const body = await request.json();
    const nombre = String(body.nombre || '').trim().toUpperCase();
    if (!nombre) {
      return NextResponse.json({ error: 'El nombre o razón social del proveedor es obligatorio' }, { status: 400 });
    }

    const nit = String(body.nit || '').trim();
    const nitLimpio = cleanNitBase(nit);

    const res = db.prepare(`
      INSERT INTO proveedores_oc (
        nombre, nit, nit_limpio, direccion, telefono, email, contacto, forma_pago, moneda, alias_busqueda, notas,
        tipo_calculo, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, aiu_iva_pct, base_iva_aiu
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      nombre,
      nit,
      nitLimpio,
      String(body.direccion || '').trim(),
      String(body.telefono || '').trim(),
      String(body.email || '').trim(),
      String(body.contacto || '').trim(),
      String(body.forma_pago || '').trim(),
      String(body.moneda || 'Pesos').trim(),
      String(body.alias_busqueda || nombre).trim(),
      String(body.notas || '').trim(),
      body.tipo_calculo === 'aiu' ? 'aiu' : 'normal',
      Number(body.aiu_admin_pct) || 0,
      Number(body.aiu_imprev_pct) || 0,
      Number(body.aiu_utilidad_pct) || 0,
      body.aiu_iva_pct !== undefined && body.aiu_iva_pct !== '' ? Number(body.aiu_iva_pct) : 19,
      body.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad'
    );

    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Órdenes de Compra',
      descripcion: `Registró proveedor "${nombre}" (NIT: ${nit || 'N/A'})`,
      registro_afectado: `PROV-${res.lastInsertRowid}`,
      datos_despues: {
        nombre,
        nit,
        telefono: String(body.telefono || '').trim(),
        direccion: String(body.direccion || '').trim(),
        forma_pago: String(body.forma_pago || '').trim(),
        tipo_calculo: body.tipo_calculo === 'aiu' ? 'aiu' : 'normal',
      },
      request,
    });

    return NextResponse.json({ id: res.lastInsertRowid, message: 'Proveedor registrado exitosamente' }, { status: 201 });
  } catch (error) {
    console.error('Proveedores OC POST error:', error);
    return NextResponse.json({ error: 'Error al crear proveedor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db) || !hasActionPermission(user, 'ordenes_compra', 'gestionar_proveedores', db)) {
      return NextResponse.json({ error: 'No tienes permisos para editar proveedores' }, { status: 403 });
    }

    const body = await request.json();
    const id = parseInt(body.id, 10);
    const nombre = String(body.nombre || '').trim().toUpperCase();
    if (!id || !nombre) {
      return NextResponse.json({ error: 'ID y nombre del proveedor son obligatorios' }, { status: 400 });
    }

    const prevProv = db.prepare('SELECT nombre, nit, telefono, direccion, email, forma_pago, tipo_calculo FROM proveedores_oc WHERE id = ?').get(id);

    const nit = String(body.nit || '').trim();
    const nitLimpio = cleanNitBase(nit);

    db.prepare(`
      UPDATE proveedores_oc SET
        nombre = ?, nit = ?, nit_limpio = ?, direccion = ?, telefono = ?,
        email = ?, contacto = ?, forma_pago = ?, moneda = ?, alias_busqueda = ?, notas = ?,
        tipo_calculo = ?, aiu_admin_pct = ?, aiu_imprev_pct = ?, aiu_utilidad_pct = ?, aiu_iva_pct = ?, base_iva_aiu = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      nombre,
      nit,
      nitLimpio,
      String(body.direccion || '').trim(),
      String(body.telefono || '').trim(),
      String(body.email || '').trim(),
      String(body.contacto || '').trim(),
      String(body.forma_pago || '').trim(),
      String(body.moneda || 'Pesos').trim(),
      String(body.alias_busqueda || nombre).trim(),
      String(body.notas || '').trim(),
      body.tipo_calculo === 'aiu' ? 'aiu' : 'normal',
      Number(body.aiu_admin_pct) || 0,
      Number(body.aiu_imprev_pct) || 0,
      Number(body.aiu_utilidad_pct) || 0,
      body.aiu_iva_pct !== undefined && body.aiu_iva_pct !== '' ? Number(body.aiu_iva_pct) : 19,
      body.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad',
      id
    );

    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Órdenes de Compra',
      descripcion: `Actualizó datos del proveedor "${nombre}"`,
      registro_afectado: `PROV-${id}`,
      datos_antes: prevProv || null,
      datos_despues: {
        nombre,
        nit,
        telefono: String(body.telefono || '').trim(),
        direccion: String(body.direccion || '').trim(),
        email: String(body.email || '').trim(),
        forma_pago: String(body.forma_pago || '').trim(),
        tipo_calculo: body.tipo_calculo === 'aiu' ? 'aiu' : 'normal',
      },
      request,
    });

    return NextResponse.json({ message: 'Proveedor actualizado exitosamente' });
  } catch (error) {
    console.error('Proveedores OC PUT error:', error);
    return NextResponse.json({ error: 'Error al actualizar proveedor' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db) || !hasActionPermission(user, 'ordenes_compra', 'eliminar', db)) {
      return NextResponse.json({ error: 'Tu cargo no tiene permisos para eliminar proveedores' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id'), 10);
    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });

    const prevProv = db.prepare('SELECT id, nombre, nit, telefono FROM proveedores_oc WHERE id = ?').get(id);
    db.prepare('UPDATE proveedores_oc SET activo = 0 WHERE id = ?').run(id);

    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Órdenes de Compra',
      descripcion: `Desactivó del directorio al proveedor "${prevProv?.nombre || '#' + id}"`,
      registro_afectado: `PROV-${id}`,
      datos_antes: prevProv || { id },
      request,
    });
    return NextResponse.json({ message: 'Proveedor eliminado del directorio activo' });
  } catch (error) {
    return NextResponse.json({ error: 'Error al eliminar proveedor' }, { status: 500 });
  }
}
