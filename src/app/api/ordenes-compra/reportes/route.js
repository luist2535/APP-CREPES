import { NextResponse } from 'next/server';

const MESES_NOMBRES = [
  '',
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MESES_CORTOS = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const SPANISH_MONTH_MAP = {
  ene: '01', enero: '01',
  feb: '02', febrero: '02',
  mar: '03', marzo: '03',
  abr: '04', abril: '04',
  may: '05', mayo: '05',
  jun: '06', junio: '06',
  jul: '07', julio: '07',
  ago: '08', agosto: '08',
  sep: '09', sept: '09', septiembre: '09', setiembre: '09',
  oct: '10', octubre: '10',
  nov: '11', noviembre: '11',
  dic: '12', diciembre: '12', diembre: '12', diciem: '12',
};

function fixYearTypo(yearStr) {
  const y = parseInt(yearStr, 10);
  if (!y) return null;
  const maxAllowed = new Date().getFullYear() + 1;
  // Corrección de error común de digitación en histórico Excel (ej. 2029 en lugar de 2026)
  if (y === 2029 && maxAllowed < 2029) return '2026';
  if (y > maxAllowed && y < 2100) return String(new Date().getFullYear());
  if (y < 2015 || y >= 2100) return null;
  return String(y);
}

function normalizeOrderDate(rawFecha, createdAt) {
  const s = String(rawFecha || '').trim();

  // 1. Formato ISO estándar YYYY-MM-DD o YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/);
  if (m) {
    const y = fixYearTypo(m[1]);
    const mo = parseInt(m[2], 10);
    const d = m[3] ? Math.min(31, Math.max(1, parseInt(m[3], 10))) : 1;
    if (y && mo >= 1 && mo <= 12) {
      const mm = String(mo).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return { date: `${y}-${mm}-${dd}`, ym: `${y}-${mm}`, year: y, month: mm };
    }
  }

  // 2. Formato DD/MM/YYYY con posibles espacios o separadores faltantes (ej. "28/07/ 2025", "19/122024", "1403/2025")
  m = s.match(/^(\d{1,2})\s*[-/.]?\s*(\d{2})\s*[-/.]?\s*(20\d{2})$/);
  if (m) {
    let d = parseInt(m[1], 10);
    let mo = parseInt(m[2], 10);
    const y = fixYearTypo(m[3]);
    if (mo > 12 && d <= 12) {
      const tmp = d;
      d = mo;
      mo = tmp;
    }
    if (y && mo >= 1 && mo <= 12) {
      const mm = String(mo).padStart(2, '0');
      const dd = String(Math.min(31, Math.max(1, d))).padStart(2, '0');
      return { date: `${y}-${mm}-${dd}`, ym: `${y}-${mm}`, year: y, month: mm };
    }
  }

  // 3. Texto en español (ej. "19 de diembre 2024", "5 mayo de 2025")
  const lower = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const yMatch = lower.match(/(20\d{2})/);
  if (yMatch) {
    const y = fixYearTypo(yMatch[1]);
    if (y) {
      for (const [k, mm] of Object.entries(SPANISH_MONTH_MAP)) {
        if (lower.includes(k)) {
          const dMatch = lower.match(/^(\d{1,2})\b/);
          const dd = dMatch ? String(Math.min(31, Math.max(1, parseInt(dMatch[1], 10)))).padStart(2, '0') : '01';
          return { date: `${y}-${mm}-${dd}`, ym: `${y}-${mm}`, year: y, month: mm };
        }
      }
    }
  }

  // 4. Fallback a created_at si es válido
  const c = String(createdAt || '').trim();
  const cm = c.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (cm && s === '') {
    return { date: `${cm[1]}-${cm[2]}-${cm[3]}`, ym: `${cm[1]}-${cm[2]}`, year: cm[1], month: cm[2] };
  }

  return { date: s || 'Sin fecha', ym: 'Sin fecha', year: 'Sin fecha', month: '' };
}

function normalizeArea(rawArea) {
  const s = String(rawArea || '').trim();
  if (!s) return 'Sin área especificada';
  const clean = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.includes('mantenim') || clean.includes('matenim') || clean.includes('mtto') || clean === 'mt') {
    return 'Mantenimiento';
  }
  if (clean.includes('logika') || clean.includes('oficina') || clean.includes('administracion') || clean.includes('administrativa')) {
    return 'Logika / Administración';
  }
  if (clean.includes('tecnolog') || clean.includes('sistemas') || clean === 'ti' || clean === 'it') {
    return 'Tecnología / Sistemas';
  }
  if (clean === 'ap' || clean.includes('alto prado')) {
    return 'PDV Alto Prado';
  }
  if (clean.includes('meridiem') || clean.includes('meridien')) {
    return 'PDV Le Meridiem';
  }
  if (clean.includes('buenavista') || clean === 'bv' || clean === 'bv1' || clean === 'bv2') {
    return 'PDV Buenavista';
  }
  if (clean.includes('alegra')) {
    return 'PDV Alegra';
  }
  if (clean.includes('mall plaza') || clean.includes('mallplaza')) {
    return 'PDV Mallplaza';
  }
  if (clean.includes('bocagrande') || clean.includes('boca grande')) {
    return 'PDV Bocagrande';
  }
  if (clean.includes('san martin')) {
    return 'PDV San Martín';
  }
  if (clean.includes('caribe plaza')) {
    return 'PDV Caribe Plaza';
  }
  if (clean.includes('serrezuela')) {
    return 'PDV La Serrezuela';
  }
  if (clean.includes('produccion') || clean.includes('planta')) {
    return 'Producción / Planta';
  }
  if (clean.includes('calidad') || clean.includes('bpm')) {
    return 'Calidad';
  }
  if (clean.includes('sst') || clean.includes('seguridad')) {
    return 'SST';
  }
  if (clean.includes('gestion humana') || clean.includes('drh') || clean.includes('recursos humanos')) {
    return 'Gestión Humana (DRH)';
  }

  // Title Case limpio para las demás sedes o áreas
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w.toUpperCase()))
    .join(' ');
}

function normalizeCurrency(rawMoneda) {
  const m = String(rawMoneda || '').toLowerCase();
  if (m.includes('usd') || m.includes('dolar') || m.includes('dólar')) return 'USD';
  if (m.includes('eur') || m.includes('euro')) return 'EUR';
  return 'COP';
}

function normalizeFormaPago(rawPago) {
  const p = String(rawPago || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!p) return 'No especificada';
  if (p.includes('anticipo') || p.includes('50%') || p.includes('60%') || p.includes('abono')) {
    return 'Anticipo / Pago Parcial';
  }
  if (p.includes('credito')) {
    if (p.includes('15')) return 'Crédito 15 días';
    if (p.includes('30')) return 'Crédito 30 días';
    if (p.includes('45') || p.includes('60')) return 'Crédito 45-60 días';
    return 'Crédito';
  }
  if (p.includes('contado') || p.includes('efectivo') || p.includes('inmediato')) {
    return 'Contado';
  }
  if (p.includes('transferencia')) {
    return 'Transferencia Bancaria';
  }
  return 'Otra condición';
}

function parseFirstItemSummary(itemsRaw) {
  if (!itemsRaw) return { primer_item: '', items_count: 0 };
  try {
    const arr = JSON.parse(itemsRaw);
    if (!Array.isArray(arr) || arr.length === 0) return { primer_item: '', items_count: 0 };
    return {
      primer_item: String(arr[0]?.descripcion || '').trim(),
      items_count: arr.length,
    };
  } catch {
    return { primer_item: '', items_count: 0 };
  }
}

export async function GET(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const canSeeOcReports = hasActionPermission(user, 'ordenes_compra', 'ver_reportes', db);
    if (!canSeeOcReports && !hasPermission(user, 'reportes', db)) {
      return NextResponse.json({ error: 'No tienes permisos para ver reportes de Órdenes de Compra' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const fAnio = searchParams.get('anio') || 'all';
    const fMes = searchParams.get('mes') || 'all';
    const fDesde = (searchParams.get('desde') || '').trim();
    const fHasta = (searchParams.get('hasta') || '').trim();
    const fEstado = searchParams.get('estado') || 'todas';
    const fArea = searchParams.get('area') || 'all';
    const fMoneda = searchParams.get('moneda') || 'todas';
    const fTipoCalculo = searchParams.get('tipo_calculo') || 'todos';

    const rows = db.prepare(`
      SELECT
        id, numero_oc, proveedor_id, proveedor_nombre, proveedor_nit,
        fecha_pedido, fecha_entrega, cotizacion_no, forma_pago, moneda,
        items, subtotal, descuento_total, iva_total, total,
        area_solicitante, estado, tipo_calculo, transporte,
        aiu_admin_pct, aiu_admin_val, aiu_imprev_pct, aiu_imprev_val,
        aiu_utilidad_pct, aiu_utilidad_val, hoja_origen, created_at
      FROM ordenes_compra
      ORDER BY id DESC
    `).all();

    const todayMs = Date.now();
    const yearsSet = new Set();
    const areasCountMap = new Map();

    // Enriquecer todas las filas primero para construir catálogos consistentes
    const enriched = rows.map((r) => {
      const dInfo = normalizeOrderDate(r.fecha_pedido, r.created_at);
      if (dInfo.year && /^\d{4}$/.test(dInfo.year)) yearsSet.add(dInfo.year);

      const areaNorm = normalizeArea(r.area_solicitante);
      areasCountMap.set(areaNorm, (areasCountMap.get(areaNorm) || 0) + 1);

      const curr = normalizeCurrency(r.moneda);
      const pagoNorm = normalizeFormaPago(r.forma_pago);
      const estado = ['borrador', 'emitida', 'aprobada', 'anulada'].includes(r.estado) ? r.estado : 'aprobada';
      const regimen = r.tipo_calculo === 'aiu' ? 'aiu' : 'normal';
      const aiuTotal = (Number(r.aiu_admin_val) || 0) + (Number(r.aiu_imprev_val) || 0) + (Number(r.aiu_utilidad_val) || 0);
      const totalNum = Number(r.total) || 0;
      const subtotalNum = Number(r.subtotal) || 0;
      const descuentoNum = Number(r.descuento_total) || 0;
      const ivaNum = Number(r.iva_total) || 0;
      const transpNum = Number(r.transporte) || 0;
      const { primer_item, items_count } = parseFirstItemSummary(r.items);

      let diasAbierta = 0;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dInfo.date)) {
        const diff = todayMs - new Date(`${dInfo.date}T12:00:00`).getTime();
        if (diff > 0) diasAbierta = Math.floor(diff / 86400000);
      }

      return {
        id: r.id,
        numero_oc: r.numero_oc,
        proveedor_id: r.proveedor_id,
        proveedor_nombre: String(r.proveedor_nombre || 'SIN PROVEEDOR').trim(),
        proveedor_nit: r.proveedor_nit || '',
        fecha_original: r.fecha_pedido || '',
        fecha_norm: dInfo.date,
        ym: dInfo.ym,
        year: dInfo.year,
        month: dInfo.month,
        cotizacion_no: r.cotizacion_no || '',
        forma_pago_original: r.forma_pago || '',
        forma_pago_norm: pagoNorm,
        moneda_original: r.moneda || 'Pesos',
        moneda_code: curr,
        area_original: r.area_solicitante || '',
        area_norm: areaNorm,
        estado,
        tipo_calculo: regimen,
        subtotal: subtotalNum,
        descuento_total: descuentoNum,
        aiu_total: Math.round(aiuTotal * 100) / 100,
        aiu_detalle: regimen === 'aiu' ? `${r.aiu_admin_pct || 0}% / ${r.aiu_imprev_pct || 0}% / ${r.aiu_utilidad_pct || 0}%` : '',
        iva_total: ivaNum,
        transporte: transpNum,
        total: totalNum,
        primer_item,
        items_count,
        dias_abierta: diasAbierta,
        hoja_origen: r.hoja_origen || '',
      };
    });

    // Órdenes emitidas / en borrador a nivel global (por si el usuario filtra otro año y quiere saber cuántas hay abiertas en total)
    const globalPendientesCount = enriched.filter((o) => o.estado === 'emitida' || o.estado === 'borrador').length;

    // Aplicar filtros seleccionados
    const filtered = enriched.filter((o) => {
      if (fAnio !== 'all' && o.year !== fAnio) return false;
      if (fMes !== 'all' && o.month !== fMes) return false;
      if (fDesde) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.fecha_norm) || o.fecha_norm < fDesde) return false;
      }
      if (fHasta) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.fecha_norm) || o.fecha_norm > fHasta) return false;
      }
      if (fEstado !== 'todas') {
        if (fEstado === 'pendientes') {
          if (o.estado !== 'emitida' && o.estado !== 'borrador') return false;
        } else if (o.estado !== fEstado) {
          return false;
        }
      }
      if (fArea !== 'all' && o.area_norm !== fArea) return false;
      if (fMoneda !== 'todas' && o.moneda_code !== fMoneda) return false;
      if (fTipoCalculo !== 'todos' && o.tipo_calculo !== fTipoCalculo) return false;
      return true;
    });

    // KPIs y acumuladores (órdenes no anuladas suman al gasto efectivo; anuladas se contabilizan aparte)
    let emitidasCount = 0, emitidasCop = 0, emitidasUsd = 0;
    let borradorCount = 0, borradorCop = 0;
    let aprobadasCount = 0, aprobadasCop = 0, aprobadasUsd = 0;
    let anuladasCount = 0, anuladasCop = 0;

    let subtotalCop = 0, descuentoCop = 0, ivaCop = 0, aiuCop = 0, transporteCop = 0, totalCop = 0;
    let totalUsd = 0, usdCount = 0;
    let totalEur = 0, eurCount = 0;
    let aiuOrdenesCount = 0, aiuOrdenesMontoCop = 0;
    let copActivasCount = 0;

    const proveedoresSet = new Set();
    const areasActivasSet = new Set();
    const monthMap = new Map();
    const supplierMap = new Map();
    const areaMap = new Map();
    const pagoMap = new Map();
    const regimenMap = {
      normal: { tipo: 'normal', label: 'IVA Estándar', ordenes_count: 0, base_neta_cop: 0, aiu_recargo_cop: 0, iva_cop: 0, total_cop: 0 },
      aiu: { tipo: 'aiu', label: 'Contratista con AIU', ordenes_count: 0, base_neta_cop: 0, aiu_recargo_cop: 0, iva_cop: 0, total_cop: 0 },
    };

    for (const o of filtered) {
      const isAnulada = o.estado === 'anulada';
      const valCop = o.moneda_code === 'COP' ? o.total : 0;
      const valUsd = o.moneda_code === 'USD' ? o.total : 0;
      const valEur = o.moneda_code === 'EUR' ? o.total : 0;

      if (o.estado === 'emitida') {
        emitidasCount++;
        emitidasCop += valCop;
        emitidasUsd += valUsd;
      } else if (o.estado === 'borrador') {
        borradorCount++;
        borradorCop += valCop;
      } else if (o.estado === 'aprobada') {
        aprobadasCount++;
        aprobadasCop += valCop;
        aprobadasUsd += valUsd;
      } else if (isAnulada) {
        anuladasCount++;
        anuladasCop += valCop;
      }

      // Serie mensual (incluye conteo por estado y monto efectivo de no anuladas)
      if (/^\d{4}-\d{2}$/.test(o.ym)) {
        if (!monthMap.has(o.ym)) {
          const [yy, mm] = o.ym.split('-');
          const mIdx = parseInt(mm, 10);
          monthMap.set(o.ym, {
            ym: o.ym,
            anio: yy,
            mes: mm,
            label: `${MESES_NOMBRES[mIdx]} ${yy}`,
            labelCorto: `${MESES_CORTOS[mIdx]} ${yy.slice(2)}`,
            total_ordenes: 0,
            activas_ordenes: 0,
            emitidas: 0,
            borrador: 0,
            aprobadas: 0,
            anuladas: 0,
            subtotal_cop: 0,
            iva_cop: 0,
            aiu_cop: 0,
            total_cop: 0,
            total_usd: 0,
            cop_count: 0,
          });
        }
        const mEntry = monthMap.get(o.ym);
        mEntry.total_ordenes++;
        if (o.estado === 'emitida') mEntry.emitidas++;
        else if (o.estado === 'borrador') mEntry.borrador++;
        else if (o.estado === 'aprobada') mEntry.aprobadas++;
        else if (isAnulada) mEntry.anuladas++;

        if (!isAnulada) {
          mEntry.activas_ordenes++;
          if (o.moneda_code === 'COP') {
            mEntry.subtotal_cop += o.subtotal;
            mEntry.iva_cop += o.iva_total;
            mEntry.aiu_cop += o.aiu_total;
            mEntry.total_cop += o.total;
            mEntry.cop_count++;
          } else if (o.moneda_code === 'USD') {
            mEntry.total_usd += o.total;
          }
        }
      }

      if (isAnulada) continue;

      // Acumuladores de órdenes vigentes (aprobadas + emitidas + borrador)
      proveedoresSet.add(o.proveedor_nombre);
      areasActivasSet.add(o.area_norm);

      if (o.moneda_code === 'COP') {
        copActivasCount++;
        subtotalCop += o.subtotal;
        descuentoCop += o.descuento_total;
        ivaCop += o.iva_total;
        aiuCop += o.aiu_total;
        transporteCop += o.transporte;
        totalCop += o.total;
      } else if (o.moneda_code === 'USD') {
        usdCount++;
        totalUsd += o.total;
      } else if (o.moneda_code === 'EUR') {
        eurCount++;
        totalEur += o.total;
      }

      if (o.tipo_calculo === 'aiu') {
        aiuOrdenesCount++;
        aiuOrdenesMontoCop += valCop;
      }

      // Regimen
      const reg = regimenMap[o.tipo_calculo] || regimenMap.normal;
      reg.ordenes_count++;
      if (o.moneda_code === 'COP') {
        reg.base_neta_cop += Math.max(0, o.subtotal - o.descuento_total);
        reg.aiu_recargo_cop += o.aiu_total;
        reg.iva_cop += o.iva_total;
        reg.total_cop += o.total;
      }

      // Proveedores
      const sKey = o.proveedor_nombre.toUpperCase();
      if (!supplierMap.has(sKey)) {
        supplierMap.set(sKey, {
          proveedor_id: o.proveedor_id || null,
          proveedor_nombre: o.proveedor_nombre,
          proveedor_nit: o.proveedor_nit,
          tipo_calculo: o.tipo_calculo,
          forma_pago: o.forma_pago_norm,
          ordenes_count: 0,
          emitidas_count: 0,
          subtotal_cop: 0,
          iva_cop: 0,
          total_cop: 0,
          total_usd: 0,
          ultima_fecha: o.fecha_norm,
        });
      }
      const sEntry = supplierMap.get(sKey);
      sEntry.ordenes_count++;
      if (o.estado === 'emitida' || o.estado === 'borrador') sEntry.emitidas_count++;
      if (!sEntry.proveedor_nit && o.proveedor_nit) sEntry.proveedor_nit = o.proveedor_nit;
      if (!sEntry.proveedor_id && o.proveedor_id) sEntry.proveedor_id = o.proveedor_id;
      if (o.tipo_calculo === 'aiu') sEntry.tipo_calculo = 'aiu';
      sEntry.subtotal_cop += o.moneda_code === 'COP' ? o.subtotal : 0;
      sEntry.iva_cop += o.moneda_code === 'COP' ? o.iva_total : 0;
      sEntry.total_cop += valCop;
      sEntry.total_usd += valUsd;
      if (o.fecha_norm > sEntry.ultima_fecha && /^\d{4}-\d{2}-\d{2}$/.test(o.fecha_norm)) {
        sEntry.ultima_fecha = o.fecha_norm;
      }

      // Áreas / PDV
      if (!areaMap.has(o.area_norm)) {
        areaMap.set(o.area_norm, {
          area: o.area_norm,
          ordenes_count: 0,
          emitidas_count: 0,
          aprobadas_count: 0,
          total_cop: 0,
          total_usd: 0,
        });
      }
      const aEntry = areaMap.get(o.area_norm);
      aEntry.ordenes_count++;
      if (o.estado === 'emitida' || o.estado === 'borrador') aEntry.emitidas_count++;
      if (o.estado === 'aprobada') aEntry.aprobadas_count++;
      aEntry.total_cop += valCop;
      aEntry.total_usd += valUsd;

      // Forma de pago
      if (!pagoMap.has(o.forma_pago_norm)) {
        pagoMap.set(o.forma_pago_norm, {
          forma_pago: o.forma_pago_norm,
          ordenes_count: 0,
          total_cop: 0,
          total_usd: 0,
        });
      }
      const pEntry = pagoMap.get(o.forma_pago_norm);
      pEntry.ordenes_count++;
      pEntry.total_cop += valCop;
      pEntry.total_usd += valUsd;
    }

    // Ordenar meses cronológicamente y calcular variaciones mes a mes
    const porMes = Array.from(monthMap.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .map((m, idx, arr) => {
        const prev = idx > 0 ? arr[idx - 1] : null;
        const varOrdenes = prev && prev.total_ordenes > 0
          ? Math.round(((m.total_ordenes - prev.total_ordenes) / prev.total_ordenes) * 1000) / 10
          : null;
        const varMonto = prev && prev.total_cop > 0
          ? Math.round(((m.total_cop - prev.total_cop) / prev.total_cop) * 1000) / 10
          : null;
        return {
          ...m,
          subtotal_cop: Math.round(m.subtotal_cop),
          iva_cop: Math.round(m.iva_cop),
          aiu_cop: Math.round(m.aiu_cop),
          total_cop: Math.round(m.total_cop),
          total_millones_cop: Math.round((m.total_cop / 1000000) * 100) / 100,
          total_usd: Math.round(m.total_usd * 100) / 100,
          ticket_promedio_cop: m.cop_count > 0 ? Math.round(m.total_cop / m.cop_count) : 0,
          variacion_ordenes_pct: varOrdenes,
          variacion_monto_pct: varMonto,
        };
      });

    let mesPico = null;
    for (const m of porMes) {
      if (!mesPico || m.total_ordenes > mesPico.ordenes) {
        mesPico = { ym: m.ym, label: m.label, ordenes: m.total_ordenes, total_cop: m.total_cop };
      }
    }

    const totalOrdenes = filtered.length;
    const ordenesActivas = totalOrdenes - anuladasCount;
    const mesesConActividad = porMes.length || 1;

    const porEstado = [
      {
        estado: 'emitida',
        label: 'Emitidas (En Trámite)',
        icon: '📤',
        count: emitidasCount,
        pct: totalOrdenes > 0 ? Math.round((emitidasCount / totalOrdenes) * 1000) / 10 : 0,
        total_cop: Math.round(emitidasCop),
        total_usd: Math.round(emitidasUsd * 100) / 100,
      },
      {
        estado: 'borrador',
        label: 'En Borrador',
        icon: '📝',
        count: borradorCount,
        pct: totalOrdenes > 0 ? Math.round((borradorCount / totalOrdenes) * 1000) / 10 : 0,
        total_cop: Math.round(borradorCop),
        total_usd: 0,
      },
      {
        estado: 'aprobada',
        label: 'Hechas / Aprobadas',
        icon: '✅',
        count: aprobadasCount,
        pct: totalOrdenes > 0 ? Math.round((aprobadasCount / totalOrdenes) * 1000) / 10 : 0,
        total_cop: Math.round(aprobadasCop),
        total_usd: Math.round(aprobadasUsd * 100) / 100,
      },
      {
        estado: 'anulada',
        label: 'Anuladas',
        icon: '🚫',
        count: anuladasCount,
        pct: totalOrdenes > 0 ? Math.round((anuladasCount / totalOrdenes) * 1000) / 10 : 0,
        total_cop: Math.round(anuladasCop),
        total_usd: 0,
      },
    ];

    const topProveedores = Array.from(supplierMap.values())
      .sort((a, b) => (b.total_cop - a.total_cop) || (b.ordenes_count - a.ordenes_count))
      .slice(0, 15)
      .map((s) => ({
        ...s,
        subtotal_cop: Math.round(s.subtotal_cop),
        iva_cop: Math.round(s.iva_cop),
        total_cop: Math.round(s.total_cop),
        total_usd: Math.round(s.total_usd * 100) / 100,
        ticket_promedio_cop: s.ordenes_count > 0 ? Math.round(s.total_cop / s.ordenes_count) : 0,
        participacion_pct: totalCop > 0 ? Math.round((s.total_cop / totalCop) * 1000) / 10 : 0,
      }));

    const topProveedoresPorFrecuencia = Array.from(supplierMap.values())
      .sort((a, b) => (b.ordenes_count - a.ordenes_count) || (b.total_cop - a.total_cop))
      .slice(0, 15)
      .map((s) => ({
        ...s,
        total_cop: Math.round(s.total_cop),
        total_usd: Math.round(s.total_usd * 100) / 100,
        ticket_promedio_cop: s.ordenes_count > 0 ? Math.round(s.total_cop / s.ordenes_count) : 0,
        participacion_pct: ordenesActivas > 0 ? Math.round((s.ordenes_count / ordenesActivas) * 1000) / 10 : 0,
      }));

    const porArea = Array.from(areaMap.values())
      .sort((a, b) => (b.total_cop - a.total_cop) || (b.ordenes_count - a.ordenes_count))
      .map((a) => ({
        ...a,
        total_cop: Math.round(a.total_cop),
        total_usd: Math.round(a.total_usd * 100) / 100,
        ticket_promedio_cop: a.ordenes_count > 0 ? Math.round(a.total_cop / a.ordenes_count) : 0,
        participacion_pct: totalCop > 0 ? Math.round((a.total_cop / totalCop) * 1000) / 10 : 0,
      }));

    const porFormaPago = Array.from(pagoMap.values())
      .sort((a, b) => b.ordenes_count - a.ordenes_count)
      .map((p) => ({
        ...p,
        total_cop: Math.round(p.total_cop),
        total_usd: Math.round(p.total_usd * 100) / 100,
        participacion_ordenes_pct: ordenesActivas > 0 ? Math.round((p.ordenes_count / ordenesActivas) * 1000) / 10 : 0,
        participacion_monto_pct: totalCop > 0 ? Math.round((p.total_cop / totalCop) * 1000) / 10 : 0,
      }));

    const porRegimen = Object.values(regimenMap).map((r) => ({
      ...r,
      base_neta_cop: Math.round(r.base_neta_cop),
      aiu_recargo_cop: Math.round(r.aiu_recargo_cop),
      iva_cop: Math.round(r.iva_cop),
      total_cop: Math.round(r.total_cop),
      participacion_pct: totalCop > 0 ? Math.round((r.total_cop / totalCop) * 1000) / 10 : 0,
    }));

    const emitidasYBorradores = filtered.filter((o) => o.estado === 'emitida' || o.estado === 'borrador');
    const recientesHechas = filtered.filter((o) => o.estado === 'aprobada').slice(0, 30);
    const anuladasLista = filtered.filter((o) => o.estado === 'anulada').slice(0, 30);
    const topMayorValor = filtered
      .filter((o) => o.estado !== 'anulada' && o.moneda_code === 'COP')
      .slice()
      .sort((a, b) => b.total - a.total)
      .slice(0, 20);

    return NextResponse.json({
      catalogos: {
        anios: Array.from(yearsSet).sort((a, b) => b.localeCompare(a)),
        areas: Array.from(areasCountMap.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([nombre, count]) => ({ nombre, count })),
      },
      kpis: {
        total_ordenes: totalOrdenes,
        ordenes_activas: ordenesActivas,
        emitidas_count: emitidasCount,
        emitidas_monto_cop: Math.round(emitidasCop),
        borrador_count: borradorCount,
        borrador_monto_cop: Math.round(borradorCop),
        pendientes_count: emitidasCount + borradorCount,
        pendientes_monto_cop: Math.round(emitidasCop + borradorCop),
        global_pendientes_count: globalPendientesCount,
        aprobadas_count: aprobadasCount,
        aprobadas_monto_cop: Math.round(aprobadasCop),
        tasa_aprobacion_pct: totalOrdenes > 0 ? Math.round((aprobadasCount / totalOrdenes) * 1000) / 10 : 0,
        anuladas_count: anuladasCount,
        anuladas_monto_cop: Math.round(anuladasCop),
        tasa_anulacion_pct: totalOrdenes > 0 ? Math.round((anuladasCount / totalOrdenes) * 1000) / 10 : 0,
        subtotal_cop: Math.round(subtotalCop),
        descuento_cop: Math.round(descuentoCop),
        iva_cop: Math.round(ivaCop),
        aiu_recargo_cop: Math.round(aiuCop),
        transporte_cop: Math.round(transporteCop),
        total_cop: Math.round(totalCop),
        total_usd: Math.round(totalUsd * 100) / 100,
        ordenes_usd_count: usdCount,
        total_eur: Math.round(totalEur * 100) / 100,
        ordenes_eur_count: eurCount,
        ticket_promedio_cop: copActivasCount > 0 ? Math.round(totalCop / copActivasCount) : 0,
        promedio_ordenes_mes: Math.round((totalOrdenes / mesesConActividad) * 10) / 10,
        promedio_gasto_mes_cop: Math.round(totalCop / mesesConActividad),
        meses_activos: porMes.length,
        proveedores_activos: proveedoresSet.size,
        areas_activas: areasActivasSet.size,
        aiu_ordenes_count: aiuOrdenesCount,
        aiu_monto_cop: Math.round(aiuOrdenesMontoCop),
        mes_pico: mesPico,
      },
      por_estado: porEstado,
      por_mes: porMes,
      ordenes_seguimiento: {
        emitidas_y_borradores: emitidasYBorradores,
        recientes_hechas: recientesHechas,
        anuladas_lista: anuladasLista,
        top_mayor_valor: topMayorValor,
      },
      top_proveedores_monto: topProveedores,
      top_proveedores_frecuencia: topProveedoresPorFrecuencia,
      por_area: porArea,
      por_forma_pago: porFormaPago,
      por_regimen: porRegimen,
      export_rows: filtered,
    });
  } catch (err) {
    console.error('Error generando reporte de órdenes de compra:', err);
    return NextResponse.json({ error: 'Error generando reporte de órdenes de compra: ' + err.message }, { status: 500 });
  }
}
