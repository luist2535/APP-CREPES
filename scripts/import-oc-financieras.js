const XLSX = require('xlsx');
const { getDb } = require('../src/lib/db');

const EXCEL_PATH = process.argv[2] || 'c:\\Users\\p.tecbqa\\Downloads\\OC FINANCIERAS CREPES CARIBE SA.xlsx';

const MESES_ES = {
  enero: '01', ene: '01',
  febrero: '02', feb: '02',
  marzo: '03', mar: '03',
  abril: '04', abr: '04',
  mayo: '05', may: '05',
  junio: '06', jun: '06',
  julio: '07', jul: '07',
  agosto: '08', ago: '08',
  septiembre: '09', setiembre: '09', sep: '09', sept: '09',
  octubre: '10', oct: '10',
  noviembre: '11', nov: '11',
  diciembre: '12', dic: '12',
};

function parseFlexibleDate(raw) {
  if (!raw && raw !== 0) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && raw > 30000 && raw < 70000) {
    const epoch = new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (!isNaN(epoch.getTime())) return epoch.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    const d = m[1].padStart(2, '0');
    const mo = m[2].padStart(2, '0');
    let y = m[3];
    if (y.length === 2) y = '20' + y;
    if (Number(mo) >= 1 && Number(mo) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${mo}-${d}`;
    }
  }

  m = s.toLowerCase().match(/(\d{1,2})\s*(?:de\s*)?([a-záéíóú]+)\s*(?:de\s*|del\s*)?(\d{4})/i);
  if (m && MESES_ES[m[2]]) {
    return `${m[3]}-${MESES_ES[m[2]]}-${m[1].padStart(2, '0')}`;
  }

  return s;
}

function cleanNitBase(nit) {
  if (!nit) return '';
  const str = String(nit).trim().replace(/^nit\.?\s*:?\s*/i, '');
  const noDv = str.split('-')[0].replace(/[^0-9]/g, '');
  return noDv.length >= 6 ? noDv : '';
}

function normalizeNameKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(S\.?A\.?S\.?|S\.?A\.?|LTDA\.?|LIMITADA|E\.?U\.?)\b/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function toNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (!v) return 0;
  const cleaned = String(v).replace(/[^0-9.,-]/g, '').trim();
  if (!cleaned) return 0;
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    return Number(cleaned.replace(',', '.')) || 0;
  }
  return Number(cleaned.replace(/,/g, '')) || 0;
}

function extractPctFromLabelOrFormula(labelStr, formulaStr, val, baseVal) {
  // Primero revisar la fórmula si existe (ej. "(H28)*12%" o "H26*0.05")
  if (formulaStr) {
    const fmPct = formulaStr.match(/(\d+(?:\.\d+)?)\s*%/);
    if (fmPct) return Number(fmPct[1]);
    const fmDec = formulaStr.match(/\*\s*(0\.\d+)/);
    if (fmDec) return Math.round(Number(fmDec[1]) * 10000) / 100;
  }
  // Luego revisar el texto de la etiqueta (ej. "Administracion 10%")
  const lblPct = String(labelStr || '').match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (lblPct) return Number(lblPct[1].replace(',', '.'));
  // Finalmente deducir desde el valor / base
  if (baseVal > 0 && val > 0) {
    return Math.round((val / baseVal) * 10000) / 100;
  }
  return 0;
}

function extractRightOfColonOrNeighbors(rowObj, colKey, neighborCols) {
  const rawCell = rowObj[colKey];
  const str = rawCell instanceof Date ? rawCell.toISOString().slice(0, 10) : String(rawCell ?? '').trim();
  const idx = str.indexOf(':');
  if (idx !== -1) {
    const after = str.slice(idx + 1).trim();
    if (after !== '') return after;
  }
  for (const nc of neighborCols) {
    const nv = rowObj[nc];
    if (nv !== '' && nv !== null && nv !== undefined) {
      if (nv instanceof Date) return nv;
      const ns = String(nv).trim();
      if (ns !== '') return ns;
    }
  }
  return '';
}

function parseSheet(sheetName, ws) {
  if (!ws || !ws['!ref']) return null;
  const rows = XLSX.utils.sheet_to_json(ws, { header: 'A', defval: '' });
  if (rows.length < 10) return null;

  const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

  let numeroOcRaw = '';
  let proveedorNombre = '';
  let proveedorDireccion = '';
  let proveedorNit = '';
  let proveedorTelefono = '';
  let fechaPedidoRaw = '';
  let fechaEntregaRaw = '';
  let lugarEntrega = '';
  let cotizacionNo = '';
  let formaPago = '';
  let moneda = '';
  let itemHeaderIdx = -1;

  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const r = rows[i];
    const aStr = String(r.A ?? '').trim();

    if (/descripci[óo]n\s*del\s*item/i.test(aStr) || /descripci[óo]n\s*del\s*item/i.test(String(r.B ?? ''))) {
      itemHeaderIdx = i;
      break;
    }

    for (let c = 0; c < COLS.length; c++) {
      const col = COLS[c];
      const cellStr = String(r[col] ?? '').trim();
      if (/orden\s*de\s*compra\s*(?:no\.?|n[úu]mero|#)/i.test(cellStr)) {
        const m = cellStr.match(/orden\s*de\s*compra\s*(?:no\.?|n[úu]mero|#)\s*:?\s*(.+)$/i);
        if (m && m[1].trim()) {
          numeroOcRaw = m[1].trim();
        } else {
          for (let k = c + 1; k < COLS.length; k++) {
            const nxt = String(r[COLS[k]] ?? '').trim();
            if (nxt) { numeroOcRaw = nxt; break; }
          }
        }
      }
    }

    if (/^se[ñn]ores\b/i.test(aStr)) {
      proveedorNombre = String(extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D'])).trim();
    } else if (/^direcci[óo]n\b/i.test(aStr)) {
      proveedorDireccion = String(extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D'])).trim();
    } else if (/^n\.?\s*i\.?\s*t\.?\b/i.test(aStr) && i >= 8) {
      proveedorNit = String(extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D'])).trim();
    } else if (/^tel[ée]fono\b/i.test(aStr) && i >= 9) {
      proveedorTelefono = String(extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D'])).trim();
    } else if (/^fecha\s*(?:de\s*)?pedido/i.test(aStr)) {
      fechaPedidoRaw = extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D']);
    } else if (/^fecha\s*(?:de\s*)?entrega/i.test(aStr)) {
      fechaEntregaRaw = extractRightOfColonOrNeighbors(r, 'A', ['B', 'C', 'D']);
    }

    for (const rc of ['E', 'F']) {
      const rStr = String(r[rc] ?? '').trim();
      if (!rStr) continue;
      const neighbors = rc === 'E' ? ['F', 'G', 'H', 'I'] : ['G', 'H', 'I'];
      if (/^entreg(?:a|ar(?:\s+en)?)\b/i.test(rStr)) {
        lugarEntrega = String(extractRightOfColonOrNeighbors(r, rc, neighbors)).trim();
      } else if (/^cotizaci[óo]n/i.test(rStr)) {
        const afterColon = rStr.replace(/^cotizaci[óo]n\s*(?:no\.?|#)?\s*:?\s*/i, '').trim();
        cotizacionNo = afterColon || String(extractRightOfColonOrNeighbors(r, rc, neighbors)).trim();
      } else if (/^forma\s*de\s*pago/i.test(rStr)) {
        formaPago = String(extractRightOfColonOrNeighbors(r, rc, neighbors)).trim();
      } else if (/^moneda\b/i.test(rStr)) {
        moneda = String(extractRightOfColonOrNeighbors(r, rc, neighbors)).trim();
      } else if (
        i >= 10 &&
        lugarEntrega &&
        !rStr.includes(':') &&
        !/^(sub\s*total|descuento|i\.?v\.?a|total|19\s*%|16\s*%)/i.test(rStr)
      ) {
        lugarEntrega = `${lugarEntrega} ${rStr}`.replace(/\s+/g, ' ').trim();
      }
    }
  }

  const tabNumMatch = sheetName.match(/(\d{2,6})/);
  const tabAlias = sheetName
    .replace(/^\s*(?:OC|C)?\s*[-#]?\s*\d+\s*[-–]?\s*/i, '')
    .replace(/\b(ANULADA|CANCELADO|CANCELADA)\b/gi, '')
    .trim();

  if (!numeroOcRaw && tabNumMatch) numeroOcRaw = tabNumMatch[1];
  const digitsMatch = String(numeroOcRaw).match(/(\d+)/);
  const numeroOc = digitsMatch
    ? `OC-${digitsMatch[1].padStart(5, '0')}`
    : (numeroOcRaw ? `OC-${numeroOcRaw}` : `OC-${sheetName.trim().slice(0, 15)}`);

  if (!proveedorNombre && tabAlias) proveedorNombre = tabAlias;
  if (itemHeaderIdx === -1 && !proveedorNombre) return null;

  let colUm = 'C', colCant = 'D', colUnit = 'E', colDscto = 'F', colIva = 'G', colLineTotal = 'H';
  if (itemHeaderIdx !== -1) {
    const hdr = rows[itemHeaderIdx];
    const valorCols = [];
    for (const c of COLS) {
      const hv = String(hdr[c] ?? '').trim().toLowerCase();
      if (hv === 'u.m' || hv === 'um' || hv === 'talla' || hv === 'unidad') colUm = c;
      else if (hv.includes('cant')) colCant = c;
      else if (hv.includes('dscto') || hv.includes('desc')) colDscto = c;
      else if (hv === 'iva' || hv.includes('i.v.a')) colIva = c;
      else if (hv.includes('valor') || hv.includes('precio') || hv === 'total') valorCols.push(c);
    }
    if (valorCols.length >= 2) {
      colUnit = valorCols[0];
      colLineTotal = valorCols[valorCols.length - 1];
    } else if (valorCols.length === 1) {
      colUnit = valorCols[0];
    }
  }

  const items = [];
  let footerStartIdx = itemHeaderIdx !== -1 ? itemHeaderIdx + 1 : 16;

  for (let i = footerStartIdx; i < rows.length; i++) {
    const r = rows[i];
    const aStr = String(r.A ?? '').trim();
    const eStr = String(r.E ?? '').trim();
    const fStr = String(r.F ?? '').trim();
    const gStr = String(r.G ?? '').trim();

    if (
      /^son\s*:/i.test(aStr) ||
      /sub\s*total/i.test(eStr) ||
      /sub\s*total/i.test(fStr) ||
      /sub\s*total/i.test(gStr) ||
      /^descuento/i.test(fStr) ||
      /^observaci[óo]n/i.test(aStr) ||
      /^area\s*solicitante/i.test(aStr)
    ) {
      footerStartIdx = i;
      break;
    }

    const desc = [r.A, r.B].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ').trim();
    const cant = toNum(r[colCant]);
    const valUnit = toNum(r[colUnit]);
    const lineTot = toNum(r[colLineTotal]);

    if (!desc && cant === 0 && valUnit === 0 && lineTot === 0) continue;

    let rawDscto = r[colDscto];
    let dsctoPct = 0;
    if (typeof rawDscto === 'string' && rawDscto.includes('%')) dsctoPct = toNum(rawDscto);
    else {
      const dn = toNum(rawDscto);
      dsctoPct = dn > 0 && dn <= 1 ? Math.round(dn * 10000) / 100 : dn;
    }

    let rawIva = r[colIva];
    let ivaPct = 19;
    if (rawIva === '' || rawIva === null || rawIva === undefined) ivaPct = 19;
    else if (typeof rawIva === 'string' && rawIva.includes('%')) ivaPct = toNum(rawIva);
    else {
      const inum = toNum(rawIva);
      ivaPct = inum === 0 ? 0 : (inum > 0 && inum <= 1 ? Math.round(inum * 10000) / 100 : inum);
    }

    const effectiveCant = cant || (valUnit > 0 && lineTot > 0 ? Math.round((lineTot / valUnit) * 100) / 100 : (desc ? 1 : 0));
    const effectiveUnit = valUnit || (effectiveCant > 0 && lineTot > 0 ? Math.round((lineTot / effectiveCant) * 100) / 100 : 0);
    const neto = lineTot || Math.round(effectiveCant * effectiveUnit * (1 - dsctoPct / 100) * 100) / 100;

    items.push({
      descripcion: desc || 'Ítem sin descripción',
      unidad: String(r[colUm] || 'UND').trim().toUpperCase() || 'UND',
      cantidad: effectiveCant,
      valor_unitario: effectiveUnit,
      descuento_pct: dsctoPct,
      iva_pct: ivaPct,
      valor_neto: neto,
      valor_total_linea: Math.round(neto * (1 + ivaPct / 100) * 100) / 100,
      imagen_url: '',
      imagen_nombre: '',
    });
  }

  let valorLetras = '';
  let excelSubTotal = null;
  let excelDescuento = null;
  let descuentoGlobalPct = 0;
  let transporte = 0;
  let excelIva = null;
  let excelTotal = null;
  let observaciones = '';
  let areaSolicitante = '';

  // Campos AIU (Administración, Imprevistos, Utilidad)
  let hasAiu = false;
  let aiuAdminPct = 0, aiuAdminVal = 0;
  let aiuImprevPct = 0, aiuImprevVal = 0;
  let aiuUtilPct = 0, aiuUtilVal = 0;
  let aiuIvaPct = 19;
  let ivaFormulaStr = '';
  let adminRowExcel = -1, imprevRowExcel = -1, utilRowExcel = -1;

  for (let i = footerStartIdx; i < rows.length; i++) {
    const r = rows[i];
    const excelRowNum = i + 1;
    const aStr = String(r.A ?? '').trim();

    if (/^son\s*:/i.test(aStr)) {
      valorLetras = aStr.replace(/^son\s*:\s*/i, '').trim();
    } else if (/^observaci[óo]ne?s?\s*:?/i.test(aStr)) {
      observaciones = aStr.replace(/^observaci[óo]ne?s?\s*:?\s*/i, '').trim();
      if (!observaciones && r.B) observaciones = String(r.B).trim();
    } else if (/^[áa]rea\s*solicitante\s*:?/i.test(aStr)) {
      areaSolicitante = aStr.replace(/^[áa]rea\s*solicitante\s*:?\s*/i, '').trim();
      if (!areaSolicitante && r.B) areaSolicitante = String(r.B).trim();
    }

    for (const lblCol of ['E', 'F', 'G']) {
      const lbl = String(r[lblCol] ?? '').trim();
      if (!lbl) continue;
      const valColLetter = r.H !== '' ? 'H' : (r.I !== '' ? 'I' : 'G');
      const val = toNum(r[valColLetter]);
      const rawCell = ws[`${valColLetter}${excelRowNum}`];
      const fStr = rawCell?.f || '';

      if (/^sub\s*total/i.test(lbl)) {
        excelSubTotal = val;
      } else if (/^descuento/i.test(lbl)) {
        excelDescuento = val;
        const dp = extractPctFromLabelOrFormula(lbl, fStr, 0, 0);
        if (dp > 0) descuentoGlobalPct = dp;
      } else if (/^transporte|^flete/i.test(lbl)) {
        transporte = val;
      } else if (/^administra|^adminisracion/i.test(lbl)) {
        hasAiu = true;
        aiuAdminVal = val;
        adminRowExcel = excelRowNum;
        aiuAdminPct = extractPctFromLabelOrFormula(lbl, fStr, val, excelSubTotal || 0);
      } else if (/^imprevist/i.test(lbl)) {
        hasAiu = true;
        aiuImprevVal = val;
        imprevRowExcel = excelRowNum;
        aiuImprevPct = extractPctFromLabelOrFormula(lbl, fStr, val, excelSubTotal || 0);
      } else if (/^utilidad/i.test(lbl)) {
        hasAiu = true;
        aiuUtilVal = val;
        utilRowExcel = excelRowNum;
        aiuUtilPct = extractPctFromLabelOrFormula(lbl, fStr, val, excelSubTotal || 0);
      } else if (/i\.?\s*v\.?\s*a/i.test(lbl)) {
        excelIva = val;
        ivaFormulaStr = fStr;
        const ip = extractPctFromLabelOrFormula(lbl, fStr, 0, 0);
        if (ip > 0) aiuIvaPct = ip;
      } else if (/^total\b/i.test(lbl) && !/total\s*neto/i.test(lbl)) {
        excelTotal = val;
      }
    }
  }

  let calcSub = 0, calcDesc = 0, calcIva = 0;
  for (const it of items) {
    const b = (Number(it.cantidad) || 0) * (Number(it.valor_unitario) || 0);
    const d = b * ((Number(it.descuento_pct) || 0) / 100);
    const n = b - d;
    const iv = n * ((Number(it.iva_pct) || 0) / 100);
    calcSub += b;
    calcDesc += d;
    calcIva += iv;
  }

  const subtotal = excelSubTotal !== null && excelSubTotal > 0 ? Math.round(excelSubTotal * 100) / 100 : Math.round(calcSub * 100) / 100;
  const descuento_total = excelDescuento !== null ? Math.round(excelDescuento * 100) / 100 : Math.round(calcDesc * 100) / 100;

  // Deducir si el IVA en AIU fue calculado sobre solo Utilidad o sobre (A + I + U) (como RYL)
  let baseIvaAiu = 'utilidad';
  if (hasAiu) {
    if (subtotal > 0) {
      if (!aiuAdminPct && aiuAdminVal > 0) aiuAdminPct = Math.round((aiuAdminVal / subtotal) * 10000) / 100;
      if (!aiuImprevPct && aiuImprevVal > 0) aiuImprevPct = Math.round((aiuImprevVal / subtotal) * 10000) / 100;
      if (!aiuUtilPct && aiuUtilVal > 0) aiuUtilPct = Math.round((aiuUtilVal / subtotal) * 10000) / 100;
    }
    const sumAiu = aiuAdminVal + aiuImprevVal + aiuUtilVal;
    const expectedOnUtil = aiuUtilVal * (aiuIvaPct / 100);
    const expectedOnSumAiu = sumAiu * (aiuIvaPct / 100);
    if (
      (ivaFormulaStr && adminRowExcel > 0 && ivaFormulaStr.includes(String(adminRowExcel))) ||
      (excelIva > 0 && sumAiu > aiuUtilVal && Math.abs(excelIva - expectedOnSumAiu) < Math.abs(excelIva - expectedOnUtil) && Math.abs(excelIva - expectedOnSumAiu) < 50)
    ) {
      baseIvaAiu = 'aiu_completo';
    }
  }

  const iva_total = excelIva !== null && (excelIva > 0 || subtotal === 0 || hasAiu)
    ? Math.round(excelIva * 100) / 100
    : Math.round(calcIva * 100) / 100;

  const computedFallbackTotal = hasAiu
    ? subtotal - descuento_total + transporte + aiuAdminVal + aiuImprevVal + aiuUtilVal + iva_total
    : subtotal - descuento_total + transporte + iva_total;

  const total = excelTotal !== null && excelTotal > 0
    ? Math.round(excelTotal * 100) / 100
    : Math.round(computedFallbackTotal * 100) / 100;

  let cleanMoneda = 'Pesos';
  const mLow = `${moneda} ${valorLetras}`.toLowerCase();
  if (mLow.includes('dolar') || mLow.includes('dólar') || mLow.includes('usd')) cleanMoneda = 'Dólares (USD)';
  else if (mLow.includes('euro') || mLow.includes('eur')) cleanMoneda = 'Euros (EUR)';

  const isAnulada =
    /\b(anulad|cancelad)/i.test(sheetName) ||
    /orden\s+de\s+compra\s+(?:cancelada|anulada)/i.test(observaciones);

  const fechaPedido = parseFlexibleDate(fechaPedidoRaw) || '2024-01-01';
  const fechaEntrega = parseFlexibleDate(fechaEntregaRaw);

  return {
    hoja_origen: sheetName,
    tab_alias: tabAlias,
    numero_oc: numeroOc,
    proveedor_nombre: (proveedorNombre || 'PROVEEDOR SIN NOMBRE').replace(/\s+/g, ' ').trim(),
    proveedor_nit: proveedorNit.replace(/\s+/g, ' ').trim(),
    proveedor_direccion: proveedorDireccion.replace(/\s+/g, ' ').trim(),
    proveedor_telefono: proveedorTelefono.replace(/\s+/g, ' ').trim(),
    fecha_pedido: fechaPedido,
    fecha_entrega: fechaEntrega,
    lugar_entrega: lugarEntrega,
    cotizacion_no: cotizacionNo,
    forma_pago: formaPago,
    moneda: cleanMoneda,
    items,
    tipo_calculo: hasAiu ? 'aiu' : 'normal',
    descuento_global_pct: descuentoGlobalPct,
    transporte: Math.round(transporte * 100) / 100,
    aiu_admin_pct: aiuAdminPct,
    aiu_admin_val: Math.round(aiuAdminVal * 100) / 100,
    aiu_imprev_pct: aiuImprevPct,
    aiu_imprev_val: Math.round(aiuImprevVal * 100) / 100,
    aiu_utilidad_pct: aiuUtilPct,
    aiu_utilidad_val: Math.round(aiuUtilVal * 100) / 100,
    aiu_iva_pct: aiuIvaPct || 19,
    base_iva_aiu: baseIvaAiu,
    subtotal,
    descuento_total,
    iva_total,
    total,
    valor_letras: valorLetras,
    observaciones,
    area_solicitante: areaSolicitante,
    estado: isAnulada ? 'anulada' : 'aprobada',
  };
}

function main() {
  console.time('Excel Read');
  const wb = XLSX.readFile(EXCEL_PATH, { cellDates: true, cellFormula: true });
  console.timeEnd('Excel Read');

  const parsedOrders = [];
  let skipped = 0;

  for (const sheetName of wb.SheetNames) {
    const parsed = parseSheet(sheetName, wb.Sheets[sheetName]);
    if (!parsed || (parsed.items.length === 0 && parsed.total === 0 && parsed.proveedor_nombre === 'PROVEEDOR SIN NOMBRE')) {
      skipped++;
      continue;
    }
    parsedOrders.push(parsed);
  }

  const byNit = new Map();
  const byName = new Map();
  const groups = [];

  for (const ord of parsedOrders) {
    const nitBase = cleanNitBase(ord.proveedor_nit);
    const normName = normalizeNameKey(ord.proveedor_nombre);
    if (!normName && !nitBase) continue;

    let grp = (nitBase && byNit.get(nitBase)) || (normName && byName.get(normName)) || null;
    if (!grp) {
      grp = {
        names: new Map(),
        nits: new Map(),
        nit_limpio: nitBase,
        direccion: '',
        telefono: '',
        forma_pago: '',
        moneda: 'Pesos',
        aliases: new Set(),
        total_ordenes: 0,
        aiu_orders_count: 0,
        last_aiu: null,
        monto_acumulado: 0,
        ultima_compra: '',
        orders: [],
      };
      groups.push(grp);
    }

    if (nitBase && !byNit.has(nitBase)) {
      byNit.set(nitBase, grp);
      if (!grp.nit_limpio) grp.nit_limpio = nitBase;
    }
    if (normName && !byName.has(normName)) {
      byName.set(normName, grp);
    }

    const pName = ord.proveedor_nombre;
    if (pName && pName !== 'PROVEEDOR SIN NOMBRE') {
      grp.names.set(pName, (grp.names.get(pName) || 0) + 1);
      grp.aliases.add(pName);
    }
    if (ord.tab_alias) grp.aliases.add(ord.tab_alias);
    if (ord.proveedor_nit) grp.nits.set(ord.proveedor_nit, (grp.nits.get(ord.proveedor_nit) || 0) + 1);
    if (ord.proveedor_direccion && ord.proveedor_direccion.length >= grp.direccion.length) grp.direccion = ord.proveedor_direccion;
    if (ord.proveedor_telefono) grp.telefono = ord.proveedor_telefono;
    if (ord.forma_pago) grp.forma_pago = ord.forma_pago;
    if (ord.moneda) grp.moneda = ord.moneda;

    if (ord.tipo_calculo === 'aiu') {
      grp.aiu_orders_count += 1;
      if (ord.aiu_admin_pct > 0 || ord.aiu_utilidad_pct > 0) {
        grp.last_aiu = {
          admin: ord.aiu_admin_pct,
          imprev: ord.aiu_imprev_pct,
          util: ord.aiu_utilidad_pct,
          iva: ord.aiu_iva_pct || 19,
          base: ord.base_iva_aiu || 'utilidad',
        };
      }
    }

    if (ord.estado !== 'anulada') {
      grp.total_ordenes += 1;
      grp.monto_acumulado += Number(ord.total) || 0;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(ord.fecha_pedido) && ord.fecha_pedido > grp.ultima_compra) {
      grp.ultima_compra = ord.fecha_pedido;
    }
    grp.orders.push(ord);
  }

  for (const grp of groups) {
    let bestName = '';
    let bestScore = -1;
    for (const [nm, freq] of grp.names.entries()) {
      const score = freq * 4 + Math.min(nm.length, 40);
      if (score > bestScore) {
        bestScore = score;
        bestName = nm;
      }
    }
    grp.canonical_nombre = (bestName || 'PROVEEDOR').toUpperCase();

    let bestNit = '';
    let bestNitFreq = -1;
    for (const [nt, freq] of grp.nits.entries()) {
      if (freq > bestNitFreq) {
        bestNitFreq = freq;
        bestNit = nt;
      }
    }
    grp.canonical_nit = bestNit;
    // Si el proveedor usa AIU habitualmente (>= 35% de sus órdenes o tiene configuración AIU reciente)
    grp.usesAiuDefault = grp.last_aiu && grp.aiu_orders_count >= Math.max(1, Math.floor(grp.orders.length * 0.35));
  }

  const db = getDb();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM ordenes_compra WHERE hoja_origen IS NOT NULL').run();
    db.prepare('DELETE FROM proveedores_oc').run();

    const insertProv = db.prepare(`
      INSERT INTO proveedores_oc (
        nombre, nit, nit_limpio, direccion, telefono, forma_pago, moneda,
        alias_busqueda, total_ordenes, monto_acumulado, ultima_compra,
        tipo_calculo, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, aiu_iva_pct, base_iva_aiu
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertOc = db.prepare(`
      INSERT INTO ordenes_compra (
        numero_oc, hoja_origen, proveedor_id,
        codigo_formato, fecha_formato, version_formato,
        proveedor_nombre, proveedor_nit, proveedor_direccion, proveedor_telefono,
        fecha_pedido, fecha_entrega, lugar_entrega, cotizacion_no, forma_pago, moneda,
        items, anexos, incluir_miniaturas_tabla,
        tipo_calculo, descuento_global_pct, transporte,
        aiu_admin_pct, aiu_admin_val, aiu_imprev_pct, aiu_imprev_val, aiu_utilidad_pct, aiu_utilidad_val, aiu_iva_pct, base_iva_aiu,
        subtotal, descuento_total, iva_total, total, valor_letras,
        observaciones, area_solicitante, directora_nombre, directora_cargo,
        estado, creado_por
      ) VALUES (
        ?, ?, ?, 'CP-F-CWB-01', '07-Dic-23', '01',
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, '[]', 1,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, 'MARILUZ VILLARREAL VÁSQUEZ', 'DIRECTORA ADMINISTRATIVA',
        ?, 1
      )
    `);

    for (const grp of groups) {
      const aliasStr = Array.from(grp.aliases).join(' | ').slice(0, 500);
      const aiu = grp.usesAiuDefault ? grp.last_aiu : null;
      const info = insertProv.run(
        grp.canonical_nombre,
        grp.canonical_nit,
        grp.nit_limpio || null,
        grp.direccion,
        grp.telefono,
        grp.forma_pago,
        grp.moneda || 'Pesos',
        aliasStr,
        grp.total_ordenes,
        Math.round(grp.monto_acumulado * 100) / 100,
        grp.ultima_compra || null,
        aiu ? 'aiu' : 'normal',
        aiu ? aiu.admin : 0,
        aiu ? aiu.imprev : 0,
        aiu ? aiu.util : 0,
        aiu ? aiu.iva : 19,
        aiu ? aiu.base : 'utilidad'
      );
      grp.dbId = info.lastInsertRowid;
    }

    for (const ord of parsedOrders) {
      const nitBase = cleanNitBase(ord.proveedor_nit);
      const normName = normalizeNameKey(ord.proveedor_nombre);
      const grp = (nitBase && byNit.get(nitBase)) || (normName && byName.get(normName)) || null;

      insertOc.run(
        ord.numero_oc,
        ord.hoja_origen,
        grp ? grp.dbId : null,
        grp ? grp.canonical_nombre : ord.proveedor_nombre,
        ord.proveedor_nit || (grp ? grp.canonical_nit : ''),
        ord.proveedor_direccion || (grp ? grp.direccion : ''),
        ord.proveedor_telefono || (grp ? grp.telefono : ''),
        ord.fecha_pedido,
        ord.fecha_entrega,
        ord.lugar_entrega,
        ord.cotizacion_no,
        ord.forma_pago || (grp ? grp.forma_pago : ''),
        ord.moneda,
        JSON.stringify(ord.items),
        ord.tipo_calculo,
        ord.descuento_global_pct,
        ord.transporte,
        ord.aiu_admin_pct,
        ord.aiu_admin_val,
        ord.aiu_imprev_pct,
        ord.aiu_imprev_val,
        ord.aiu_utilidad_pct,
        ord.aiu_utilidad_val,
        ord.aiu_iva_pct,
        ord.base_iva_aiu,
        ord.subtotal,
        ord.descuento_total,
        ord.iva_total,
        ord.total,
        ord.valor_letras,
        ord.observaciones,
        ord.area_solicitante,
        ord.estado
      );
    }
  });

  tx();

  const aiuOrdersCount = db.prepare("SELECT COUNT(*) as c FROM ordenes_compra WHERE tipo_calculo = 'aiu'").get().c;
  const aiuProvs = db.prepare("SELECT nombre, aiu_admin_pct, aiu_imprev_pct, aiu_utilidad_pct, base_iva_aiu, total_ordenes FROM proveedores_oc WHERE tipo_calculo = 'aiu' ORDER BY total_ordenes DESC").all();
  console.log('AIU Orders imported:', aiuOrdersCount);
  console.log('Suppliers with default AIU profile:', aiuProvs);
}

main();
