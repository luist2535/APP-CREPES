import { NextResponse } from 'next/server';

function computeTotals(items = [], moneda = 'Pesos', customLetras = '', calcOpts = {}) {
  const { numeroALetras } = require('@/lib/ocExcelGenerator');
  const isAiu = calcOpts.tipo_calculo === 'aiu';
  const descGlobalPct = Math.max(0, Math.min(100, Number(calcOpts.descuento_global_pct) || 0));
  const transporte = Math.max(0, Number(calcOpts.transporte) || 0);

  let subtotal = 0;
  let descuentoItems = 0;
  let ivaItems = 0;

  const cleanItems = (Array.isArray(items) ? items : []).map((it) => {
    const cantidad = Number(it.cantidad) || 0;
    const valor_unitario = Number(it.valor_unitario) || 0;
    const descuento_pct = Math.max(0, Math.min(100, Number(it.descuento_pct) || 0));
    const iva_pct = isAiu
      ? 0
      : (it.iva_pct !== undefined && it.iva_pct !== '' ? Math.max(0, Number(it.iva_pct) || 0) : 19);

    const bruto = cantidad * valor_unitario;
    const desc = bruto * (descuento_pct / 100);
    const neto = bruto - desc;
    const iva = neto * (iva_pct / 100);

    subtotal += bruto;
    descuentoItems += desc;
    ivaItems += iva;

    return {
      descripcion: String(it.descripcion || '').trim(),
      unidad: String(it.unidad || 'UND').trim().toUpperCase() || 'UND',
      cantidad,
      valor_unitario,
      descuento_pct,
      iva_pct,
      valor_neto: Math.round(neto * 100) / 100,
      valor_total_linea: Math.round((neto + iva) * 100) / 100,
      imagen_url: it.imagen_url || '',
      imagen_nombre: it.imagen_nombre || '',
    };
  });

  subtotal = Math.round(subtotal * 100) / 100;
  const descuento_total = descGlobalPct > 0
    ? Math.round(subtotal * (descGlobalPct / 100) * 100) / 100
    : Math.round(descuentoItems * 100) / 100;

  const baseNeta = Math.max(0, subtotal - descuento_total);

  let aiu_admin_pct = 0, aiu_admin_val = 0;
  let aiu_imprev_pct = 0, aiu_imprev_val = 0;
  let aiu_utilidad_pct = 0, aiu_utilidad_val = 0;
  let aiu_iva_pct = 19;
  let base_iva_aiu = 'utilidad';
  let iva_total = 0;
  let total = 0;

  if (isAiu) {
    aiu_admin_pct = Math.max(0, Number(calcOpts.aiu_admin_pct) || 0);
    aiu_imprev_pct = Math.max(0, Number(calcOpts.aiu_imprev_pct) || 0);
    aiu_utilidad_pct = Math.max(0, Number(calcOpts.aiu_utilidad_pct) || 0);
    aiu_iva_pct = calcOpts.aiu_iva_pct !== undefined && calcOpts.aiu_iva_pct !== '' ? Math.max(0, Number(calcOpts.aiu_iva_pct) || 0) : 19;
    base_iva_aiu = calcOpts.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad';

    aiu_admin_val = Math.round(baseNeta * (aiu_admin_pct / 100) * 100) / 100;
    aiu_imprev_val = Math.round(baseNeta * (aiu_imprev_pct / 100) * 100) / 100;
    aiu_utilidad_val = Math.round(baseNeta * (aiu_utilidad_pct / 100) * 100) / 100;

    const baseParaIva = base_iva_aiu === 'aiu_completo'
      ? (aiu_admin_val + aiu_imprev_val + aiu_utilidad_val)
      : aiu_utilidad_val;

    iva_total = Math.round(baseParaIva * (aiu_iva_pct / 100) * 100) / 100;
    total = Math.round((baseNeta + aiu_admin_val + aiu_imprev_val + aiu_utilidad_val + iva_total + transporte) * 100) / 100;
  } else {
    iva_total = descGlobalPct > 0
      ? Math.round(ivaItems * (1 - descGlobalPct / 100) * 100) / 100
      : Math.round(ivaItems * 100) / 100;
    total = Math.round((baseNeta + iva_total + transporte) * 100) / 100;
  }

  const valor_letras = customLetras && String(customLetras).trim()
    ? String(customLetras).trim()
    : numeroALetras(total, moneda);

  return {
    cleanItems,
    tipo_calculo: isAiu ? 'aiu' : 'normal',
    descuento_global_pct: descGlobalPct,
    transporte: Math.round(transporte * 100) / 100,
    aiu_admin_pct,
    aiu_admin_val,
    aiu_imprev_pct,
    aiu_imprev_val,
    aiu_utilidad_pct,
    aiu_utilidad_val,
    aiu_iva_pct,
    base_iva_aiu,
    subtotal,
    descuento_total,
    iva_total,
    total,
    valor_letras,
  };
}

function getNextNumeroOc(db) {
  const allRows = db.prepare('SELECT numero_oc FROM ordenes_compra').all();
  const existingSet = new Set();
  for (const r of allRows) {
    const raw = String(r.numero_oc || '').trim();
    if (raw) existingSet.add(raw.toUpperCase());
  }

  const recentRows = db.prepare('SELECT numero_oc FROM ordenes_compra ORDER BY id DESC LIMIT 150').all();
  let maxNum = 0;
  for (const r of recentRows) {
    const raw = String(r.numero_oc || '').trim();
    if (!raw) continue;
    const m = raw.match(/^OC[-_\s]*0*(\d{1,6})$/i) || raw.match(/(\d{1,6})$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum && n < 900000) maxNum = n;
    }
  }
  if (maxNum === 0) {
    maxNum = allRows.length;
  }
  let candidateNum = maxNum + 1;
  let candidate = `OC-${String(candidateNum).padStart(5, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `OC-${String(candidateNum).padStart(5, '0')}`;
  }
  return candidate;
}

function syncSupplierOnSave(db, info) {
  const cleanName = String(info.nombre || '').trim().toUpperCase();
  if (!cleanName) return null;
  const nitClean = info.nit ? String(info.nit).split('-')[0].replace(/[^0-9]/g, '') : '';

  let existing = null;
  if (info.proveedor_id) {
    existing = db.prepare('SELECT * FROM proveedores_oc WHERE id = ?').get(parseInt(info.proveedor_id, 10));
  }
  if (!existing && nitClean.length >= 6) {
    existing = db.prepare('SELECT * FROM proveedores_oc WHERE nit_limpio = ? LIMIT 1').get(nitClean);
  }
  if (!existing) {
    existing = db.prepare('SELECT * FROM proveedores_oc WHERE UPPER(nombre) = ? LIMIT 1').get(cleanName);
  }

  if (existing) {
    const addOrd = info.estado !== 'anulada' ? 1 : 0;
    const addMonto = info.estado !== 'anulada' ? (Number(info.total) || 0) : 0;
    db.prepare(`
      UPDATE proveedores_oc SET
        nit = COALESCE(NULLIF(?, ''), nit),
        direccion = COALESCE(NULLIF(?, ''), direccion),
        telefono = COALESCE(NULLIF(?, ''), telefono),
        forma_pago = COALESCE(NULLIF(?, ''), forma_pago),
        total_ordenes = total_ordenes + ?,
        monto_acumulado = monto_acumulado + ?,
        ultima_compra = CASE WHEN ? > COALESCE(ultima_compra, '') THEN ? ELSE ultima_compra END,
        tipo_calculo = CASE WHEN ? = 'aiu' THEN 'aiu' ELSE tipo_calculo END,
        aiu_admin_pct = CASE WHEN ? = 'aiu' THEN ? ELSE aiu_admin_pct END,
        aiu_imprev_pct = CASE WHEN ? = 'aiu' THEN ? ELSE aiu_imprev_pct END,
        aiu_utilidad_pct = CASE WHEN ? = 'aiu' THEN ? ELSE aiu_utilidad_pct END,
        aiu_iva_pct = CASE WHEN ? = 'aiu' THEN ? ELSE aiu_iva_pct END,
        base_iva_aiu = CASE WHEN ? = 'aiu' THEN ? ELSE base_iva_aiu END,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      info.nit || '', info.direccion || '', info.telefono || '', info.forma_pago || '',
      addOrd, addMonto, info.fecha_pedido || '', info.fecha_pedido || '',
      info.tipo_calculo,
      info.tipo_calculo, info.aiu_admin_pct || 0,
      info.tipo_calculo, info.aiu_imprev_pct || 0,
      info.tipo_calculo, info.aiu_utilidad_pct || 0,
      info.tipo_calculo, info.aiu_iva_pct || 19,
      info.tipo_calculo, info.base_iva_aiu || 'utilidad',
      existing.id
    );
    return existing.id;
  }

  const res = db.prepare(`
    INSERT INTO proveedores_oc (
      nombre, nit, nit_limpio, direccion, telefono, forma_pago, moneda,
      alias_busqueda, total_ordenes, monto_acumulado, ultima_compra,
      tipo_calculo, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, aiu_iva_pct, base_iva_aiu
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cleanName,
    info.nit || '',
    nitClean.length >= 6 ? nitClean : null,
    info.direccion || '',
    info.telefono || '',
    info.forma_pago || '',
    info.moneda || 'Pesos',
    cleanName,
    info.estado !== 'anulada' ? 1 : 0,
    info.estado !== 'anulada' ? (Number(info.total) || 0) : 0,
    info.fecha_pedido || null,
    info.tipo_calculo === 'aiu' ? 'aiu' : 'normal',
    info.aiu_admin_pct || 0,
    info.aiu_imprev_pct || 0,
    info.aiu_utilidad_pct || 0,
    info.aiu_iva_pct || 19,
    info.base_iva_aiu || 'utilidad'
  );
  return res.lastInsertRowid;
}

export async function GET(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { buildOrdenCompraWorkbook } = require('@/lib/ocExcelGenerator');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Órdenes de Compra' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const action = searchParams.get('action');

    if (action === 'blank_template') {
      const wb = await buildOrdenCompraWorkbook({ items: [] });
      const buffer = await wb.xlsx.writeBuffer();
      return new Response(buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="Plantilla_CP-F-CWB-01_Orden_De_Compra.xlsx"',
        },
      });
    }

    if (action === 'meta') {
      const proveedores = db.prepare(`
        SELECT id, nombre as proveedor_nombre, nit as proveedor_nit,
               direccion as proveedor_direccion, telefono as proveedor_telefono,
               forma_pago, moneda, alias_busqueda, total_ordenes,
               tipo_calculo, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, aiu_iva_pct, base_iva_aiu
        FROM proveedores_oc
        WHERE activo = 1
        ORDER BY total_ordenes DESC, nombre ASC
      `).all();

      const areas = db.prepare('SELECT id, nombre FROM areas WHERE activa = 1 ORDER BY nombre ASC').all();
      const pdvs = db.prepare('SELECT p.id, p.nombre, p.direccion, c.nombre as ciudad FROM pdv p LEFT JOIN ciudades c ON p.ciudad_id = c.id WHERE p.activo = 1 ORDER BY p.nombre ASC').all();

      const stats = db.prepare(`
        SELECT
          COUNT(*) as total_ordenes,
          SUM(CASE WHEN estado = 'aprobada' THEN 1 ELSE 0 END) as hechas_count,
          SUM(CASE WHEN estado IN ('borrador', 'emitida') THEN 1 ELSE 0 END) as pendientes_count,
          SUM(CASE WHEN tipo_calculo = 'aiu' THEN 1 ELSE 0 END) as aiu_count,
          SUM(CASE WHEN estado = 'anulada' THEN 1 ELSE 0 END) as anuladas_count,
          SUM(CASE WHEN estado != 'anulada' AND moneda = 'Pesos' THEN total ELSE 0 END) as monto_total_pesos
        FROM ordenes_compra
      `).get();

      const totalProveedores = db.prepare('SELECT COUNT(*) as c FROM proveedores_oc WHERE activo = 1').get()?.c || 0;

      return NextResponse.json({
        nextNumeroOc: getNextNumeroOc(db),
        canEditNumeroOc: hasActionPermission(user, 'ordenes_compra', 'editar_numero_oc', db),
        proveedores,
        areas,
        pdvs,
        kpis: {
          total_ordenes: stats?.total_ordenes || 0,
          hechas_count: stats?.hechas_count || 0,
          pendientes_count: stats?.pendientes_count || 0,
          aiu_count: stats?.aiu_count || 0,
          anuladas_count: stats?.anuladas_count || 0,
          monto_total_pesos: stats?.monto_total_pesos || 0,
          total_proveedores: totalProveedores,
        },
      });
    }

    if (id) {
      const orden = db.prepare(`
        SELECT o.*, u1.nombre as creador_nombre, u2.nombre as aprobador_nombre
        FROM ordenes_compra o
        LEFT JOIN users u1 ON o.creado_por = u1.id
        LEFT JOIN users u2 ON o.aprobado_por = u2.id
        WHERE o.id = ?
      `).get(parseInt(id, 10));

      if (!orden) return NextResponse.json({ error: 'Orden de compra no encontrada' }, { status: 404 });

      let items = [];
      let anexos = [];
      try { items = JSON.parse(orden.items || '[]'); } catch {}
      try { anexos = JSON.parse(orden.anexos || '[]'); } catch {}

      if (action === 'download') {
        if (!hasActionPermission(user, 'ordenes_compra', 'exportar_excel', db)) {
          return NextResponse.json({ error: 'Tu cargo no tiene permiso para exportar Órdenes de Compra a Excel.' }, { status: 403 });
        }
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Exportar',
          modulo: 'Órdenes de Compra',
          descripcion: `Exportó Excel CP-F-CWB-01 de Orden de Compra ${orden.numero_oc} (${orden.proveedor_nombre})`,
          registro_afectado: orden.numero_oc,
          request,
        });

        const wb = await buildOrdenCompraWorkbook({
          ...orden,
          items,
          anexos,
          incluir_miniaturas_tabla: Boolean(orden.incluir_miniaturas_tabla),
        });
        const buffer = await wb.xlsx.writeBuffer();
        const provSafe = String(orden.proveedor_nombre || 'Proveedor')
          .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ ]/g, '')
          .trim()
          .replace(/\s+/g, '_')
          .slice(0, 28);
        const filename = `OC_${orden.numero_oc}_${provSafe}.xlsx`;

        return new Response(buffer, {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
          },
        });
      }

      return NextResponse.json({
        orden: { ...orden, items_lista: items, anexos_lista: anexos },
      });
    }

    const estado = searchParams.get('estado');
    const tipoCalculo = searchParams.get('tipo_calculo');
    const q = (searchParams.get('q') || '').trim();
    const numeroQ = (searchParams.get('numero') || '').trim();
    const proveedorQ = (searchParams.get('proveedor') || '').trim();
    const proveedorId = searchParams.get('proveedor_id');
    const itemQ = (searchParams.get('item') || '').trim();
    const areaQ = (searchParams.get('area') || '').trim();
    const desde = (searchParams.get('desde') || '').trim();
    const hasta = (searchParams.get('hasta') || '').trim();
    const sort = searchParams.get('sort') || 'relevancia';

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(150, Math.max(10, parseInt(searchParams.get('limit') || '35', 10)));
    const offset = (page - 1) * limit;

    let where = 'WHERE 1=1';
    const params = [];
    const scoreTerms = [];
    const scoreParams = [];

    if (estado && estado !== 'todas') {
      if (estado === 'pendientes') {
        where += " AND o.estado IN ('borrador', 'emitida')";
      } else {
        where += ' AND o.estado = ?';
        params.push(estado);
      }
    }
    if (tipoCalculo && tipoCalculo !== 'todos') {
      where += " AND COALESCE(o.tipo_calculo, 'normal') = ?";
      params.push(tipoCalculo);
    }
    if (proveedorId) {
      where += ' AND o.proveedor_id = ?';
      params.push(parseInt(proveedorId, 10));
    }
    if (numeroQ) {
      const digitsRaw = numeroQ.replace(/^oc[\s-]*/i, '');
      const digitsNoZero = digitsRaw.replace(/^0+/, '') || digitsRaw;
      const padded5 = /^\d+$/.test(digitsNoZero) ? `OC-${digitsNoZero.padStart(5, '0')}` : numeroQ.toUpperCase();
      where += ' AND (o.numero_oc LIKE ? OR o.hoja_origen LIKE ? OR o.cotizacion_no LIKE ? OR o.numero_oc LIKE ?)';
      params.push(`%${numeroQ}%`, `%${numeroQ}%`, `%${numeroQ}%`, digitsNoZero ? `%${digitsNoZero}%` : `%${numeroQ}%`);

      scoreTerms.push(
        "(CASE WHEN UPPER(o.numero_oc) = ? THEN 1000 WHEN UPPER(o.numero_oc) LIKE ? THEN 800 WHEN UPPER(COALESCE(o.cotizacion_no, '')) = ? THEN 650 WHEN UPPER(COALESCE(o.cotizacion_no, '')) LIKE ? THEN 400 ELSE 100 END)"
      );
      scoreParams.push(padded5, `%-${digitsNoZero.padStart(5, '0')}`, numeroQ.toUpperCase(), `${numeroQ.toUpperCase()}%`);
    }
    if (proveedorQ) {
      where += ` AND (
        o.proveedor_nombre LIKE ? OR o.proveedor_nit LIKE ? OR o.hoja_origen LIKE ?
        OR p.alias_busqueda LIKE ?
      )`;
      const lk = `%${proveedorQ}%`;
      params.push(lk, lk, lk, lk);

      scoreTerms.push(
        "(CASE WHEN UPPER(o.proveedor_nombre) LIKE ? THEN 500 WHEN UPPER(o.proveedor_nombre) LIKE ? THEN 320 WHEN UPPER(COALESCE(o.proveedor_nit, '')) LIKE ? THEN 450 ELSE 150 END)"
      );
      scoreParams.push(`${proveedorQ.toUpperCase()}%`, `%${proveedorQ.toUpperCase()}%`, `${proveedorQ.toUpperCase()}%`);
    }
    if (itemQ) {
      where += ' AND (o.items LIKE ? OR o.observaciones LIKE ?)';
      params.push(`%${itemQ}%`, `%${itemQ}%`);

      scoreTerms.push('(CASE WHEN LOWER(o.items) LIKE LOWER(?) THEN 300 ELSE 120 END)');
      scoreParams.push(`%${itemQ}%`);
    }
    if (areaQ) {
      where += ' AND (o.area_solicitante LIKE ? OR o.lugar_entrega LIKE ?)';
      params.push(`%${areaQ}%`, `%${areaQ}%`);
    }
    if (desde) {
      where += ' AND o.fecha_pedido >= ?';
      params.push(desde);
    }
    if (hasta) {
      where += ' AND o.fecha_pedido <= ?';
      params.push(hasta);
    }
    if (q) {
      const digitsRaw = q.replace(/^oc[\s-]*/i, '');
      const digitsNoZero = digitsRaw.replace(/^0+/, '') || digitsRaw;
      const padded5 = /^\d+$/.test(digitsNoZero) ? `OC-${digitsNoZero.padStart(5, '0')}` : q.toUpperCase();
      const lk = `%${q}%`;
      where += ` AND (
        o.numero_oc LIKE ? OR o.numero_oc LIKE ? OR o.hoja_origen LIKE ?
        OR o.proveedor_nombre LIKE ? OR o.proveedor_nit LIKE ? OR p.alias_busqueda LIKE ?
        OR o.cotizacion_no LIKE ? OR o.area_solicitante LIKE ? OR o.items LIKE ? OR o.observaciones LIKE ?
      )`;
      params.push(lk, digitsNoZero ? `%${digitsNoZero}%` : lk, lk, lk, lk, lk, lk, lk, lk, lk);

      scoreTerms.push(`(
        (CASE WHEN UPPER(o.numero_oc) = ? THEN 1000 WHEN UPPER(o.numero_oc) LIKE ? THEN 750 ELSE 0 END) +
        (CASE WHEN UPPER(o.proveedor_nombre) LIKE ? THEN 600 WHEN UPPER(o.proveedor_nombre) LIKE ? THEN 380 ELSE 0 END) +
        (CASE WHEN UPPER(COALESCE(o.cotizacion_no, '')) = ? THEN 500 WHEN UPPER(COALESCE(o.cotizacion_no, '')) LIKE ? THEN 300 ELSE 0 END) +
        (CASE WHEN LOWER(o.items) LIKE LOWER(?) THEN 220 ELSE 0 END)
      )`);
      scoreParams.push(
        padded5,
        `%${digitsNoZero}`,
        `${q.toUpperCase()}%`,
        `%${q.toUpperCase()}%`,
        q.toUpperCase(),
        `%${q.toUpperCase()}%`,
        lk
      );
    }

    const relevanceSelect = scoreTerms.length > 0 ? `(${scoreTerms.join(' + ')}) as _relevance` : '0 as _relevance';
    let orderByClause = 'ORDER BY o.id DESC';
    if (sort === 'relevancia' && scoreTerms.length > 0) {
      orderByClause = 'ORDER BY _relevance DESC, o.id DESC';
    } else if (sort === 'antigua') {
      orderByClause = 'ORDER BY o.fecha_pedido ASC, o.id ASC';
    } else if (sort === 'mayor_valor') {
      orderByClause = 'ORDER BY o.total DESC, o.id DESC';
    } else if (sort === 'menor_valor') {
      orderByClause = 'ORDER BY o.total ASC, o.id DESC';
    }

    const countRow = db.prepare(`
      SELECT COUNT(*) as c, COALESCE(SUM(CASE WHEN o.estado != 'anulada' THEN o.total ELSE 0 END), 0) as sum_total
      FROM ordenes_compra o
      LEFT JOIN proveedores_oc p ON o.proveedor_id = p.id
      ${where}
    `).get(...params);

    const totalFiltered = countRow?.c || 0;
    const sumFiltered = countRow?.sum_total || 0;

    const rows = db.prepare(`
      SELECT o.id, o.numero_oc, o.hoja_origen, o.proveedor_id,
             o.proveedor_nombre, o.proveedor_nit, o.proveedor_telefono,
             o.fecha_pedido, o.fecha_entrega, o.cotizacion_no, o.forma_pago, o.moneda,
             o.tipo_calculo, o.aiu_admin_pct, o.aiu_imprev_pct, o.aiu_utilidad_pct,
             o.subtotal, o.descuento_total, o.iva_total, o.total,
             o.area_solicitante, o.observaciones, o.estado, o.items, o.anexos, o.created_at,
             ${relevanceSelect}
      FROM ordenes_compra o
      LEFT JOIN proveedores_oc p ON o.proveedor_id = p.id
      ${where}
      ${orderByClause}
      LIMIT ? OFFSET ?
    `).all(...scoreParams, ...params, limit, offset).map((r) => {
      let itemsCount = 0;
      let imagesCount = 0;
      let primerItem = '';
      try {
        const parsedItems = JSON.parse(r.items || '[]');
        itemsCount = parsedItems.length;
        primerItem = parsedItems[0]?.descripcion || '';
        imagesCount += parsedItems.filter((x) => Boolean(x.imagen_url)).length;
      } catch {}
      try {
        const parsedAnexos = JSON.parse(r.anexos || '[]');
        imagesCount += parsedAnexos.length;
      } catch {}
      const { items, anexos, ...rest } = r;
      return {
        ...rest,
        items_count: itemsCount,
        images_count: imagesCount,
        primer_item: primerItem.slice(0, 95),
      };
    });

    return NextResponse.json({
      ordenes: rows,
      totalFiltered,
      sumFiltered,
      page,
      totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
      nextNumeroOc: getNextNumeroOc(db),
      canEditNumeroOc: hasActionPermission(user, 'ordenes_compra', 'editar_numero_oc', db),
    });
  } catch (error) {
    console.error('Ordenes Compra GET error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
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
    if (!hasPermission(user, 'ordenes_compra', db) || !hasActionPermission(user, 'ordenes_compra', 'crear', db)) {
      return NextResponse.json({ error: 'No tienes permisos para crear Órdenes de Compra' }, { status: 403 });
    }

    const body = await request.json();
    const estado = ['borrador', 'emitida', 'aprobada', 'anulada'].includes(body.estado) ? body.estado : 'aprobada';
    const isBorrador = estado === 'borrador';
    const rawProvName = String(body.proveedor_nombre || '').trim();
    const proveedorNombre = rawProvName || (isBorrador ? 'PROVEEDOR POR DEFINIR' : '');
    if (!proveedorNombre) {
      return NextResponse.json({ error: 'El nombre del proveedor (Señores) es obligatorio' }, { status: 400 });
    }

    const allItems = Array.isArray(body.items) ? body.items : [];
    const rawItems = isBorrador
      ? allItems
      : allItems.filter((i) => String(i.descripcion || '').trim() !== '');
    if (!isBorrador && rawItems.length === 0) {
      return NextResponse.json({ error: 'Debes agregar al menos un ítem con descripción' }, { status: 400 });
    }

    const moneda = String(body.moneda || 'Pesos').trim() || 'Pesos';
    const calc = computeTotals(
      rawItems,
      moneda,
      body.auto_letras === false ? body.valor_letras : '',
      body
    );

    const suggestedNext = getNextNumeroOc(db);
    const canEditNumero = hasActionPermission(user, 'ordenes_compra', 'editar_numero_oc', db);
    const requestedNo = String(body.numero_oc || '').trim();
    const numeroOc = (canEditNumero && requestedNo) ? requestedNo : suggestedNext;

    const dup = db.prepare(
      'SELECT id, proveedor_nombre FROM ordenes_compra WHERE UPPER(TRIM(numero_oc)) = UPPER(TRIM(?)) LIMIT 1'
    ).get(numeroOc);
    if (dup) {
      return NextResponse.json(
        { error: `El número de orden "${numeroOc}" ya existe (${dup.proveedor_nombre}). Usa el siguiente consecutivo (${suggestedNext}) u otro número disponible.` },
        { status: 409 }
      );
    }
    const fechaPedido = String(body.fecha_pedido || new Date().toISOString().slice(0, 10));
    const anexos = Array.isArray(body.anexos) ? body.anexos : [];

    const provId = rawProvName
      ? syncSupplierOnSave(db, {
          proveedor_id: body.proveedor_id,
          nombre: proveedorNombre,
          nit: String(body.proveedor_nit || '').trim(),
          direccion: String(body.proveedor_direccion || '').trim(),
          telefono: String(body.proveedor_telefono || '').trim(),
          forma_pago: String(body.forma_pago || '').trim(),
          moneda,
          total: calc.total,
          fecha_pedido: fechaPedido,
          estado,
          tipo_calculo: calc.tipo_calculo,
          aiu_admin_pct: calc.aiu_admin_pct,
          aiu_imprev_pct: calc.aiu_imprev_pct,
          aiu_utilidad_pct: calc.aiu_utilidad_pct,
          aiu_iva_pct: calc.aiu_iva_pct,
          base_iva_aiu: calc.base_iva_aiu,
        })
      : null;

    const result = db.prepare(`
      INSERT INTO ordenes_compra (
        numero_oc, proveedor_id, codigo_formato, fecha_formato, version_formato,
        proveedor_nombre, proveedor_nit, proveedor_direccion, proveedor_telefono,
        fecha_pedido, fecha_entrega, lugar_entrega, cotizacion_no, forma_pago, moneda,
        items, anexos, incluir_miniaturas_tabla,
        tipo_calculo, descuento_global_pct, transporte,
        aiu_admin_pct, aiu_admin_val, aiu_imprev_pct, aiu_imprev_val, aiu_utilidad_pct, aiu_utilidad_val, aiu_iva_pct, base_iva_aiu,
        subtotal, descuento_total, iva_total, total, valor_letras,
        observaciones, area_solicitante, directora_nombre, directora_cargo, firma_autoriza,
        estado, creado_por, aprobado_por
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      numeroOc,
      provId,
      body.codigo_formato || 'CP-F-CWB-01',
      body.fecha_formato || '07-Dic-23',
      body.version_formato || '01',
      proveedorNombre.toUpperCase(),
      String(body.proveedor_nit || '').trim(),
      String(body.proveedor_direccion || '').trim(),
      String(body.proveedor_telefono || '').trim(),
      fechaPedido,
      String(body.fecha_entrega || '').trim(),
      String(body.lugar_entrega || '').trim(),
      String(body.cotizacion_no || '').trim(),
      String(body.forma_pago || '').trim(),
      moneda,
      JSON.stringify(calc.cleanItems),
      JSON.stringify(anexos),
      body.incluir_miniaturas_tabla === false ? 0 : 1,
      calc.tipo_calculo,
      calc.descuento_global_pct,
      calc.transporte,
      calc.aiu_admin_pct,
      calc.aiu_admin_val,
      calc.aiu_imprev_pct,
      calc.aiu_imprev_val,
      calc.aiu_utilidad_pct,
      calc.aiu_utilidad_val,
      calc.aiu_iva_pct,
      calc.base_iva_aiu,
      calc.subtotal,
      calc.descuento_total,
      calc.iva_total,
      calc.total,
      calc.valor_letras,
      String(body.observaciones || '').trim(),
      String(body.area_solicitante || '').trim(),
      String(body.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ').trim(),
      String(body.directora_cargo || 'DIRECTORA ADMINISTRATIVA').trim(),
      body.firma_autoriza || null,
      estado,
      user.id,
      estado === 'aprobada' ? user.id : null
    );

    logAudit({
      user,
      accion: 'Crear',
      modulo: 'Órdenes de Compra',
      descripcion: `Creó Orden de Compra ${numeroOc} (${calc.tipo_calculo.toUpperCase()}) para "${proveedorNombre}" por $${calc.total.toLocaleString('es-CO')}`,
      registro_afectado: numeroOc,
      datos_despues: { id: result.lastInsertRowid, numero_oc: numeroOc, tipo_calculo: calc.tipo_calculo, total: calc.total },
      request,
    });

    return NextResponse.json({
      id: result.lastInsertRowid,
      numero_oc: numeroOc,
      total: calc.total,
      valor_letras: calc.valor_letras,
      message: `Orden de Compra ${numeroOc} guardada exitosamente`,
    }, { status: 201 });
  } catch (error) {
    console.error('Ordenes Compra POST error:', error);
    return NextResponse.json({ error: 'Error interno al guardar la orden de compra' }, { status: 500 });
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
    if (!hasPermission(user, 'ordenes_compra', db)) {
      return NextResponse.json({ error: 'No tienes permisos para editar Órdenes de Compra' }, { status: 403 });
    }

    const body = await request.json();
    const id = parseInt(body.id, 10);
    if (!id) return NextResponse.json({ error: 'ID de orden requerido' }, { status: 400 });

    const existing = db.prepare('SELECT * FROM ordenes_compra WHERE id = ?').get(id);
    if (!existing) return NextResponse.json({ error: 'Orden de compra no encontrada' }, { status: 404 });

    if (body.only_numero_oc) {
      if (!hasActionPermission(user, 'ordenes_compra', 'editar_numero_oc', db)) {
        return NextResponse.json(
          { error: 'Tu cargo no tiene permiso para editar el Número de Orden.' },
          { status: 403 }
        );
      }
      const nuevoNumero = String(body.numero_oc || '').trim();
      if (!nuevoNumero) {
        return NextResponse.json({ error: 'El Número de Orden no puede estar vacío.' }, { status: 400 });
      }
      const dup = db.prepare(
        'SELECT id, proveedor_nombre FROM ordenes_compra WHERE UPPER(TRIM(numero_oc)) = UPPER(TRIM(?)) AND id != ? LIMIT 1'
      ).get(nuevoNumero, id);
      if (dup) {
        return NextResponse.json(
          { error: `El número "${nuevoNumero}" ya pertenece a otra orden (${dup.proveedor_nombre}).` },
          { status: 409 }
        );
      }

      db.prepare(`
        UPDATE ordenes_compra
        SET numero_oc = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(nuevoNumero, id);

      if (existing.numero_oc !== nuevoNumero) {
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Órdenes de Compra',
          descripcion: `Cambió Número de Orden de "${existing.numero_oc}" a "${nuevoNumero}" (${existing.proveedor_nombre})`,
          registro_afectado: nuevoNumero,
          datos_antes: { numero_oc: existing.numero_oc },
          datos_despues: { numero_oc: nuevoNumero },
          request,
        });
      }

      return NextResponse.json({
        id,
        numero_oc: nuevoNumero,
        nextNumeroOc: getNextNumeroOc(db),
        message: `Número de orden actualizado a ${nuevoNumero}`,
      });
    }

    if (body.only_status) {
      const nextEstado = ['borrador', 'emitida', 'aprobada', 'anulada'].includes(body.estado) ? body.estado : existing.estado;
      if (nextEstado === 'aprobada' && !hasActionPermission(user, 'ordenes_compra', 'aprobar', db)) {
        return NextResponse.json({ error: 'Tu cargo no tiene permiso para aprobar Órdenes de Compra.' }, { status: 403 });
      }
      if (nextEstado !== 'aprobada' && !hasActionPermission(user, 'ordenes_compra', 'editar', db)) {
        return NextResponse.json({ error: 'Tu cargo no tiene permiso para cambiar el estado de Órdenes de Compra.' }, { status: 403 });
      }
      const firma = body.firma_autoriza !== undefined ? body.firma_autoriza : existing.firma_autoriza;
      db.prepare(`
        UPDATE ordenes_compra
        SET estado = ?, firma_autoriza = ?, aprobado_por = CASE WHEN ? = 'aprobada' THEN ? ELSE aprobado_por END,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(nextEstado, firma, nextEstado, user.id, id);

      if (existing.estado !== nextEstado) {
        logAudit({
          user,
          accion: nextEstado === 'aprobada' ? 'Aprobar' : 'Editar',
          modulo: 'Órdenes de Compra',
          severidad: nextEstado === 'anulada' ? 'critico' : 'info',
          descripcion: `Cambió estado de Orden de Compra ${existing.numero_oc} (${existing.proveedor_nombre}) de "${existing.estado}" a "${nextEstado}"`,
          registro_afectado: existing.numero_oc,
          datos_antes: { estado: existing.estado },
          datos_despues: { estado: nextEstado },
          request,
        });
      }
      return NextResponse.json({ message: `Estado actualizado a ${nextEstado}` });
    }

    if (!hasActionPermission(user, 'ordenes_compra', 'editar', db)) {
      return NextResponse.json({ error: 'Tu cargo no tiene permiso para editar Órdenes de Compra.' }, { status: 403 });
    }

    const nextEstado = ['borrador', 'emitida', 'aprobada', 'anulada'].includes(body.estado) ? body.estado : existing.estado;
    const isBorrador = nextEstado === 'borrador';
    const rawProvName = String(body.proveedor_nombre || '').trim();
    const proveedorNombre = rawProvName || (isBorrador ? 'PROVEEDOR POR DEFINIR' : '');
    const allItems = Array.isArray(body.items) ? body.items : [];
    const rawItems = isBorrador
      ? allItems
      : allItems.filter((i) => String(i.descripcion || '').trim() !== '');
    if (!isBorrador && (!proveedorNombre || rawItems.length === 0)) {
      return NextResponse.json({ error: 'Proveedor y al menos un ítem son obligatorios' }, { status: 400 });
    }

    const moneda = String(body.moneda || existing.moneda || 'Pesos').trim();
    const calc = computeTotals(
      rawItems,
      moneda,
      body.auto_letras === false ? body.valor_letras : '',
      body
    );
    const anexos = Array.isArray(body.anexos) ? body.anexos : [];
    const estado = ['borrador', 'emitida', 'aprobada', 'anulada'].includes(body.estado) ? body.estado : existing.estado;

    const requestedNo = String(body.numero_oc || existing.numero_oc).trim() || existing.numero_oc;
    let finalNumeroOc = existing.numero_oc;
    if (requestedNo !== existing.numero_oc) {
      if (!hasActionPermission(user, 'ordenes_compra', 'editar_numero_oc', db)) {
        return NextResponse.json(
          { error: 'Tu cargo no tiene permiso para modificar el Número de Orden.' },
          { status: 403 }
        );
      }
      const dup = db.prepare(
        'SELECT id, proveedor_nombre FROM ordenes_compra WHERE UPPER(TRIM(numero_oc)) = UPPER(TRIM(?)) AND id != ? LIMIT 1'
      ).get(requestedNo, id);
      if (dup) {
        return NextResponse.json(
          { error: `El número "${requestedNo}" ya pertenece a otra orden (${dup.proveedor_nombre}).` },
          { status: 409 }
        );
      }
      finalNumeroOc = requestedNo;
    }

    db.prepare(`
      UPDATE ordenes_compra SET
        numero_oc = ?, proveedor_nombre = ?, proveedor_nit = ?, proveedor_direccion = ?, proveedor_telefono = ?,
        fecha_pedido = ?, fecha_entrega = ?, lugar_entrega = ?, cotizacion_no = ?, forma_pago = ?, moneda = ?,
        items = ?, anexos = ?, incluir_miniaturas_tabla = ?,
        tipo_calculo = ?, descuento_global_pct = ?, transporte = ?,
        aiu_admin_pct = ?, aiu_admin_val = ?, aiu_imprev_pct = ?, aiu_imprev_val = ?,
        aiu_utilidad_pct = ?, aiu_utilidad_val = ?, aiu_iva_pct = ?, base_iva_aiu = ?,
        subtotal = ?, descuento_total = ?, iva_total = ?, total = ?, valor_letras = ?,
        observaciones = ?, area_solicitante = ?, directora_nombre = ?, directora_cargo = ?, firma_autoriza = ?,
        estado = ?, aprobado_por = CASE WHEN ? = 'aprobada' THEN ? ELSE aprobado_por END,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      finalNumeroOc,
      proveedorNombre.toUpperCase(),
      String(body.proveedor_nit || '').trim(),
      String(body.proveedor_direccion || '').trim(),
      String(body.proveedor_telefono || '').trim(),
      String(body.fecha_pedido || existing.fecha_pedido),
      String(body.fecha_entrega || '').trim(),
      String(body.lugar_entrega || '').trim(),
      String(body.cotizacion_no || '').trim(),
      String(body.forma_pago || '').trim(),
      moneda,
      JSON.stringify(calc.cleanItems),
      JSON.stringify(anexos),
      body.incluir_miniaturas_tabla === false ? 0 : 1,
      calc.tipo_calculo,
      calc.descuento_global_pct,
      calc.transporte,
      calc.aiu_admin_pct,
      calc.aiu_admin_val,
      calc.aiu_imprev_pct,
      calc.aiu_imprev_val,
      calc.aiu_utilidad_pct,
      calc.aiu_utilidad_val,
      calc.aiu_iva_pct,
      calc.base_iva_aiu,
      calc.subtotal,
      calc.descuento_total,
      calc.iva_total,
      calc.total,
      calc.valor_letras,
      String(body.observaciones || '').trim(),
      String(body.area_solicitante || '').trim(),
      String(body.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ').trim(),
      String(body.directora_cargo || 'DIRECTORA ADMINISTRATIVA').trim(),
      body.firma_autoriza !== undefined ? body.firma_autoriza : existing.firma_autoriza,
      estado,
      estado,
      user.id,
      id
    );

    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Órdenes de Compra',
      descripcion: `Editó Orden de Compra ${finalNumeroOc} (${calc.tipo_calculo.toUpperCase()}) — Total $${calc.total.toLocaleString('es-CO')}`,
      registro_afectado: finalNumeroOc,
      datos_antes: {
        numero_oc: existing.numero_oc,
        proveedor_nombre: existing.proveedor_nombre,
        proveedor_nit: existing.proveedor_nit,
        cotizacion_no: existing.cotizacion_no,
        area_solicitante: existing.area_solicitante,
        tipo_calculo: existing.tipo_calculo,
        subtotal: existing.subtotal,
        iva_total: existing.iva_total,
        total: existing.total,
        estado: existing.estado,
      },
      datos_despues: {
        numero_oc: finalNumeroOc,
        proveedor_nombre: proveedorNombre.toUpperCase(),
        proveedor_nit: String(body.proveedor_nit || '').trim(),
        cotizacion_no: String(body.cotizacion_no || '').trim(),
        area_solicitante: String(body.area_solicitante || '').trim(),
        tipo_calculo: calc.tipo_calculo,
        subtotal: calc.subtotal,
        iva_total: calc.iva_total,
        total: calc.total,
        estado,
      },
      request,
    });

    return NextResponse.json({ id, total: calc.total, valor_letras: calc.valor_letras, message: 'Orden de Compra actualizada exitosamente' });
  } catch (error) {
    console.error('Ordenes Compra PUT error:', error);
    return NextResponse.json({ error: 'Error interno al actualizar la orden de compra' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'ordenes_compra', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Órdenes de Compra' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = parseInt(searchParams.get('id'), 10);
    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });

    const prev = db.prepare('SELECT id, numero_oc, proveedor_nombre, total, estado, creado_por FROM ordenes_compra WHERE id = ?').get(id);
    if (!prev) return NextResponse.json({ error: 'Orden no encontrada' }, { status: 404 });

    const canDeleteAny = hasActionPermission(user, 'ordenes_compra', 'eliminar', db);
    if (!canDeleteAny && prev.creado_por !== user.id) {
      return NextResponse.json({ error: 'Tu cargo no tiene permisos para eliminar Órdenes de Compra de otros usuarios' }, { status: 403 });
    }

    db.prepare('DELETE FROM ordenes_compra WHERE id = ?').run(id);

    logAudit({
      user,
      accion: 'Eliminar',
      modulo: 'Órdenes de Compra',
      descripcion: `Eliminó Orden de Compra ${prev.numero_oc} (${prev.proveedor_nombre})`,
      registro_afectado: prev.numero_oc,
      datos_antes: prev,
      request,
    });

    return NextResponse.json({ message: 'Orden de Compra eliminada' });
  } catch (error) {
    console.error('Ordenes Compra DELETE error:', error);
    return NextResponse.json({ error: 'Error interno al eliminar la orden' }, { status: 500 });
  }
}
