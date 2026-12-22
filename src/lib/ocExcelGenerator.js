const path = require('path');
const fs = require('fs');
const Excel = require('exceljs');

// ======================================================
// Conversor de números a letras en Español (Pesos / Moneda)
// ======================================================
function numeroALetras(num, moneda = 'Pesos') {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return `CERO ${monedaToLabel(moneda)}`;

  const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const especiales = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const decenas = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  function menorMil(v) {
    if (v === 0) return '';
    if (v === 100) return 'CIEN';
    const c = Math.floor(v / 100);
    const resto = v % 100;
    let txt = centenas[c];
    if (resto > 0) {
      if (txt) txt += ' ';
      if (resto < 10) {
        txt += unidades[resto];
      } else if (resto < 20) {
        txt += especiales[resto - 10];
      } else if (resto < 30) {
        txt += resto === 20 ? 'VEINTE' : 'VEINTI' + unidades[resto - 20];
      } else {
        const d = Math.floor(resto / 10);
        const u = resto % 10;
        txt += decenas[d] + (u > 0 ? ' Y ' + unidades[u] : '');
      }
    }
    return txt;
  }

  let resto = Math.abs(n);
  const partes = [];

  const milesMillones = Math.floor(resto / 1000000000);
  resto %= 1000000000;
  if (milesMillones > 0) {
    partes.push((milesMillones === 1 ? 'MIL' : `${menorMil(milesMillones)} MIL`));
  }

  const millones = Math.floor(resto / 1000000);
  resto %= 1000000;
  if (millones > 0) {
    if (millones === 1 && milesMillones === 0) {
      partes.push('UN MILLÓN');
    } else {
      partes.push(`${menorMil(millones)} MILLONES`);
    }
  } else if (milesMillones > 0) {
    partes.push('MILLONES');
  }

  const miles = Math.floor(resto / 1000);
  resto %= 1000;
  if (miles > 0) {
    partes.push(miles === 1 ? 'MIL' : `${menorMil(miles)} MIL`);
  }

  if (resto > 0) {
    partes.push(menorMil(resto));
  }

  const dePreposicion = resto === 0 && (millones > 0 || milesMillones > 0) ? ' DE' : '';
  return `${partes.join(' ')}${dePreposicion} ${monedaToLabel(moneda)}`.replace(/\s+/g, ' ').trim();
}

function monedaToLabel(moneda = 'Pesos') {
  const m = String(moneda || 'Pesos').toLowerCase();
  if (m.includes('usd') || m.includes('dolar') || m.includes('dólar')) return 'DÓLARES AMERICANOS (USD)';
  if (m.includes('eur') || m.includes('euro')) return 'EUROS (EUR)';
  return 'PESOS M/CTE';
}

function resolveImageBuffer(imgSource) {
  if (!imgSource || typeof imgSource !== 'string') return null;
  try {
    if (imgSource.startsWith('data:image/')) {
      const match = imgSource.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (!match) return null;
      let ext = match[1].toLowerCase();
      if (ext === 'jpg') ext = 'jpeg';
      if (!['png', 'jpeg', 'gif'].includes(ext)) ext = 'png';
      return { buffer: Buffer.from(match[2], 'base64'), extension: ext };
    }
    if (imgSource.startsWith('/')) {
      const diskPath = path.join(process.cwd(), 'public', imgSource.replace(/^\/+/, ''));
      if (fs.existsSync(diskPath)) {
        let ext = path.extname(diskPath).toLowerCase().replace('.', '');
        if (ext === 'jpg') ext = 'jpeg';
        if (!['png', 'jpeg', 'gif'].includes(ext)) return null;
        return { buffer: fs.readFileSync(diskPath), extension: ext };
      }
    }
  } catch (e) {
    console.error('Error leyendo imagen para Excel OC:', e.message);
  }
  return null;
}

/**
 * Construye un Workbook de Excel con el formato oficial CP-F-CWB-01 (Orden De Compra)
 * de CREPES CARIBE S.A. + hoja opcional de Anexo Fotográfico / Soportes.
 */
async function buildOrdenCompraWorkbook(orden = {}) {
  const wb = new Excel.Workbook();
  wb.creator = 'Crepes en Punto — Departamento de Compras';
  wb.created = new Date();

  const ws = wb.addWorksheet('Orden de Compra', {
    pageSetup: {
      paperSize: 9, // A4 / Carta compatible
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 },
    },
    views: [{ showGridLines: false }],
  });

  // 9 columnas A..I alineadas exactamente con el formato CP-F-CWB-01
  ws.columns = [
    { key: 'A', width: 13 },
    { key: 'B', width: 16 },
    { key: 'C', width: 18 },
    { key: 'D', width: 8.5 },
    { key: 'E', width: 10.5 },
    { key: 'F', width: 14 },
    { key: 'G', width: 8.5 },
    { key: 'H', width: 8.5 },
    { key: 'I', width: 16 },
  ];

  const med = { style: 'medium', color: { argb: 'FF000000' } };
  const thin = { style: 'thin', color: { argb: 'FF000000' } };

  const fontBase = (size = 9, bold = false) => ({ name: 'Calibri', size, bold, color: { argb: 'FF000000' } });
  const currencyFmt = '"$" #,##0;("$" #,##0);"$" -';

  // ── Fila 1: Franja superior del marco controlado ──
  ws.mergeCells('A1:I1');
  ws.getRow(1).height = 10;

  // ── Filas 2..4: Encabezado Documento Controlado ──
  ws.mergeCells('A2:A4');
  ws.mergeCells('B2:I2');
  ws.mergeCells('B3:I3');
  ws.mergeCells('B4:D4');
  ws.mergeCells('E4:G4');
  ws.mergeCells('H4:I4');

  ws.getRow(2).height = 19;
  ws.getRow(3).height = 19;
  ws.getRow(4).height = 18;

  ws.getCell('B2').value = 'DEPARTAMENTO DE COMPRAS';
  ws.getCell('B2').font = fontBase(11, true);
  ws.getCell('B2').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('B3').value = 'Orden De Compra';
  ws.getCell('B3').font = fontBase(11, true);
  ws.getCell('B3').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('B4').value = `Código: ${orden.codigo_formato || 'CP-F-CWB-01'}`;
  ws.getCell('E4').value = `Fecha: ${orden.fecha_formato || '07-Dic-23'}`;
  ws.getCell('H4').value = `Versión: ${orden.version_formato || '01'}`;
  ['B4', 'E4', 'H4'].forEach((addr) => {
    ws.getCell(addr).font = fontBase(9.5, true);
    ws.getCell(addr).alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Insertar Logo Crepes & Waffles en A2:A4
  const logoCandidates = [
    path.join(process.cwd(), 'public', 'images', 'logo-crepes-round-brown.png'),
    path.join(process.cwd(), 'public', 'images', 'logo-crepes-brown.png'),
  ];
  const logoFile = logoCandidates.find((p) => fs.existsSync(p));
  if (logoFile) {
    try {
      const logoId = wb.addImage({ filename: logoFile, extension: 'png' });
      ws.addImage(logoId, {
        tl: { col: 0.16, row: 1.12 },
        ext: { width: 64, height: 64 },
      });
    } catch (e) {
      console.warn('No se pudo insertar logo en OC Excel:', e.message);
    }
  }

  // ── Filas 5..11: Datos de CREPES CARIBE S.A. y No. de Orden ──
  ws.getRow(5).height = 8;
  const companyLines = [
    orden.empresa_nombre || 'CREPES CARIBE S.A.',
    orden.empresa_nit || 'Nit. 802.006.391 -1',
    orden.empresa_direccion || 'Vía 40 #85-999, Parque industrial Logika vía 40',
    orden.empresa_ciudad || 'Barranquilla - Colombia',
    orden.empresa_telefono || 'Teléfono: (5) 3582662',
  ];
  companyLines.forEach((txt, idx) => {
    const r = 6 + idx;
    ws.getRow(r).height = 15;
    ws.mergeCells(`A${r}:E${r}`);
    ws.getCell(`A${r}`).value = txt;
    ws.getCell(`A${r}`).font = fontBase(9.5, true);
    ws.getCell(`A${r}`).alignment = { vertical: 'middle', horizontal: 'left' };
  });

  ws.mergeCells('F8:H8');
  ws.getCell('F8').value = 'ORDEN DE COMPRA No.';
  ws.getCell('F8').font = fontBase(8.5, true);
  ws.getCell('F8').alignment = { vertical: 'middle', horizontal: 'right' };

  ws.getCell('I8').value = orden.numero_oc || '';
  ws.getCell('I8').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF8B1E1E' } };
  ws.getCell('I8').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getRow(11).height = 10;

  // ── Filas 12..18: Datos del Proveedor y Condiciones ──
  const fmtDate = (d) => {
    if (!d) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const [y, m, day] = d.split('-');
      return `${day}/${m}/${y}`;
    }
    return String(d);
  };

  const metaRows = [
    { r: 12, lLabel: 'Señores:', lVal: orden.proveedor_nombre || '', rLabel: 'Entrega:', rVal: orden.lugar_entrega || '' },
    { r: 13, lLabel: 'Dirección:', lVal: orden.proveedor_direccion || '', rLabel: '', rVal: '' },
    { r: 14, lLabel: 'N.I.T:', lVal: orden.proveedor_nit || '', rLabel: 'Cotización No. :', rVal: orden.cotizacion_no || '' },
    { r: 15, lLabel: 'Teléfono:', lVal: orden.proveedor_telefono || '', rLabel: 'Forma de pago:', rVal: orden.forma_pago || '' },
    { r: 16, lLabel: 'Fecha Pedido:', lVal: fmtDate(orden.fecha_pedido), rLabel: 'Moneda:', rVal: orden.moneda || 'Pesos' },
    { r: 17, lLabel: 'Fecha Entrega:', lVal: fmtDate(orden.fecha_entrega), rLabel: '', rVal: '' },
  ];

  metaRows.forEach(({ r, lLabel, lVal, rLabel, rVal }) => {
    ws.getRow(r).height = 16;
    ws.mergeCells(`B${r}:D${r}`);
    ws.getCell(`A${r}`).value = lLabel;
    ws.getCell(`A${r}`).font = fontBase(9, true);
    ws.getCell(`A${r}`).alignment = { vertical: 'middle', horizontal: 'left' };

    ws.getCell(`B${r}`).value = lVal;
    ws.getCell(`B${r}`).font = fontBase(9, false);
    ws.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'left' };

    if (rLabel) {
      ws.mergeCells(`E${r}:F${r}`);
      ws.mergeCells(`G${r}:I${r}`);
      ws.getCell(`E${r}`).value = rLabel;
      ws.getCell(`E${r}`).font = fontBase(9, true);
      ws.getCell(`E${r}`).alignment = { vertical: 'middle', horizontal: 'left' };

      ws.getCell(`G${r}`).value = rVal;
      ws.getCell(`G${r}`).font = fontBase(9, r === 16);
      ws.getCell(`G${r}`).alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });

  ws.getRow(18).height = 8;

  // ── Fila 19: Encabezado Tabla de Ítems ──
  const headerRowIdx = 19;
  ws.getRow(headerRowIdx).height = 19;
  ws.mergeCells(`A${headerRowIdx}:C${headerRowIdx}`);
  const itemHeaders = [
    ['A', 'Descripción del Item'],
    ['D', 'U.M'],
    ['E', 'Cantidad'],
    ['F', 'Valor'],
    ['G', 'Dscto'],
    ['H', 'IVA'],
    ['I', 'Valor'],
  ];
  itemHeaders.forEach(([col, text]) => {
    const cell = ws.getCell(`${col}${headerRowIdx}`);
    cell.value = text;
    cell.font = fontBase(9.5, true);
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F3EE' } };
  });

  // ── Filas de Ítems (mínimo 4 filas como el formato original, expandible dinámicamente) ──
  const rawItems = Array.isArray(orden.items) ? orden.items : [];
  const totalItemRows = Math.max(4, rawItems.length);
  const firstItemRow = 20;
  const lastItemRow = firstItemRow + totalItemRows - 1;
  const includeThumbnailsInTable = Boolean(orden.incluir_miniaturas_tabla);

  let calcSubTotal = 0;
  let calcDescuento = 0;
  let calcIva = 0;

  for (let i = 0; i < totalItemRows; i++) {
    const r = firstItemRow + i;
    const item = rawItems[i] || null;
    const hasInlineImg = includeThumbnailsInTable && item && item.imagen_url;
    ws.getRow(r).height = hasInlineImg ? 54 : 24;
    ws.mergeCells(`A${r}:C${r}`);

    const cant = item ? Number(item.cantidad) || 0 : null;
    const valUnit = item ? Number(item.valor_unitario) || 0 : null;
    const dsctoDec = item ? (Number(item.descuento_pct) || 0) / 100 : 0;
    const ivaDec = item && item.iva_pct !== undefined && item.iva_pct !== '' ? Number(item.iva_pct) / 100 : 0.19;

    if (item && (item.descripcion || cant || valUnit)) {
      const bruto = (cant || 0) * (valUnit || 0);
      const descVal = bruto * dsctoDec;
      const neto = bruto - descVal;
      const ivaVal = neto * ivaDec;
      calcSubTotal += bruto;
      calcDescuento += descVal;
      calcIva += ivaVal;
    }

    ws.getCell(`A${r}`).value = item ? (item.descripcion || '') : '';
    ws.getCell(`A${r}`).font = fontBase(9, false);
    ws.getCell(`A${r}`).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: hasInlineImg ? 6 : 0 };

    ws.getCell(`D${r}`).value = item ? (item.unidad || 'UND') : 'UND';
    ws.getCell(`D${r}`).font = fontBase(9, false);
    ws.getCell(`D${r}`).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(`E${r}`).value = cant !== null && cant !== 0 ? cant : (item && item.descripcion ? 0 : null);
    ws.getCell(`E${r}`).font = fontBase(9, false);
    ws.getCell(`E${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(`E${r}`).numFmt = '#,##0.##';

    ws.getCell(`F${r}`).value = valUnit !== null && valUnit !== 0 ? valUnit : (item && item.descripcion ? 0 : null);
    ws.getCell(`F${r}`).font = fontBase(9, false);
    ws.getCell(`F${r}`).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(`F${r}`).numFmt = currencyFmt;

    ws.getCell(`G${r}`).value = dsctoDec;
    ws.getCell(`G${r}`).font = fontBase(9, false);
    ws.getCell(`G${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(`G${r}`).numFmt = '0%';

    ws.getCell(`H${r}`).value = ivaDec;
    ws.getCell(`H${r}`).font = fontBase(9, false);
    ws.getCell(`H${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(`H${r}`).numFmt = '0%';

    const lineNet = (cant || 0) * (valUnit || 0) * (1 - dsctoDec);
    ws.getCell(`I${r}`).value = { formula: `E${r}*F${r}*(1-G${r})`, result: lineNet };
    ws.getCell(`I${r}`).font = fontBase(9, false);
    ws.getCell(`I${r}`).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(`I${r}`).numFmt = currencyFmt;

    if (hasInlineImg) {
      const imgData = resolveImageBuffer(item.imagen_url);
      if (imgData) {
        try {
          const imgId = wb.addImage({ buffer: imgData.buffer, extension: imgData.extension });
          ws.addImage(imgId, {
            tl: { col: 0.08, row: r - 1 + 0.08 },
            ext: { width: 46, height: 46 },
          });
        } catch (e) {}
      }
    }
  }

  // Espacio blanco debajo de la tabla (como en el PDF original)
  const spacerRow = lastItemRow + 1;
  ws.getRow(spacerRow).height = 30;

  // ── Bloque SON + Totales (Dinámico: IVA Normal vs Formato AIU Contratistas) ──
  const isAiu = orden.tipo_calculo === 'aiu';
  const descGlobalPct = Number(orden.descuento_global_pct) || 0;
  const transporteVal = Number(orden.transporte) || 0;

  const finalSub = orden.subtotal !== undefined && Number(orden.subtotal) > 0 ? Number(orden.subtotal) : calcSubTotal;
  const finalDesc = orden.descuento_total !== undefined
    ? Number(orden.descuento_total)
    : (descGlobalPct > 0 ? Math.round(finalSub * (descGlobalPct / 100) * 100) / 100 : calcDescuento);
  const baseAfterDesc = Math.max(0, finalSub - finalDesc);

  const aPct = Number(orden.aiu_admin_pct) || 0;
  const iPct = Number(orden.aiu_imprev_pct) || 0;
  const uPct = Number(orden.aiu_utilidad_pct) || 0;
  const aiuIvaPct = orden.aiu_iva_pct !== undefined && orden.aiu_iva_pct !== '' ? Number(orden.aiu_iva_pct) : 19;
  const baseIvaAiu = orden.base_iva_aiu === 'aiu_completo' ? 'aiu_completo' : 'utilidad';

  const aVal = isAiu ? (orden.aiu_admin_val !== undefined && Number(orden.aiu_admin_val) > 0 ? Number(orden.aiu_admin_val) : Math.round(baseAfterDesc * (aPct / 100) * 100) / 100) : 0;
  const iVal = isAiu ? (orden.aiu_imprev_val !== undefined && Number(orden.aiu_imprev_val) > 0 ? Number(orden.aiu_imprev_val) : Math.round(baseAfterDesc * (iPct / 100) * 100) / 100) : 0;
  const uVal = isAiu ? (orden.aiu_utilidad_val !== undefined && Number(orden.aiu_utilidad_val) > 0 ? Number(orden.aiu_utilidad_val) : Math.round(baseAfterDesc * (uPct / 100) * 100) / 100) : 0;

  const computedAiuIva = baseIvaAiu === 'aiu_completo'
    ? Math.round((aVal + iVal + uVal) * (aiuIvaPct / 100) * 100) / 100
    : Math.round(uVal * (aiuIvaPct / 100) * 100) / 100;

  const finalIva = isAiu
    ? (orden.iva_total !== undefined && Number(orden.iva_total) > 0 ? Number(orden.iva_total) : computedAiuIva)
    : (orden.iva_total !== undefined && (Number(orden.iva_total) > 0 || finalSub === 0) ? Number(orden.iva_total) : calcIva);

  const calcTotal = isAiu
    ? baseAfterDesc + aVal + iVal + uVal + finalIva + transporteVal
    : baseAfterDesc + finalIva + transporteVal;

  const sonText = orden.valor_letras
    ? `SON: ${orden.valor_letras}`
    : (rawItems.length > 0 ? `SON: ${numeroALetras(calcTotal, orden.moneda || 'Pesos')}` : 'SON:');

  const totStart = spacerRow + 1;
  const totalsRows = [];

  // Fila 0: Sub Total
  totalsRows.push({
    key: 'sub',
    label: 'Sub Total:',
    formula: `SUM(I${firstItemRow}:I${lastItemRow})`,
    result: finalSub,
  });

  if (isAiu) {
    if (finalDesc > 0) {
      totalsRows.push({
        key: 'desc',
        label: descGlobalPct > 0 ? `Descuento (${descGlobalPct}%):` : 'Descuento:',
        valueOnly: finalDesc,
      });
    }
    totalsRows.push({
      key: 'adm',
      label: `Administración ${aPct}%:`,
      makeFormula: (rowMap) => `${rowMap.desc ? `(I${rowMap.sub}-I${rowMap.desc})` : `I${rowMap.sub}`}*${aPct / 100}`,
      result: aVal,
    });
    totalsRows.push({
      key: 'imp',
      label: `Imprevistos ${iPct}%:`,
      makeFormula: (rowMap) => `${rowMap.desc ? `(I${rowMap.sub}-I${rowMap.desc})` : `I${rowMap.sub}`}*${iPct / 100}`,
      result: iVal,
    });
    totalsRows.push({
      key: 'util',
      label: `Utilidad ${uPct}%:`,
      makeFormula: (rowMap) => `${rowMap.desc ? `(I${rowMap.sub}-I${rowMap.desc})` : `I${rowMap.sub}`}*${uPct / 100}`,
      result: uVal,
    });
    totalsRows.push({
      key: 'iva',
      label: `IVA sobre utilidad ${aiuIvaPct}%:`,
      makeFormula: (rowMap) =>
        baseIvaAiu === 'aiu_completo'
          ? `(I${rowMap.adm}+I${rowMap.imp}+I${rowMap.util})*${aiuIvaPct / 100}`
          : `I${rowMap.util}*${aiuIvaPct / 100}`,
      result: finalIva,
    });
    if (transporteVal > 0) {
      totalsRows.push({ key: 'trans', label: 'Transporte:', valueOnly: transporteVal });
    }
    totalsRows.push({
      key: 'tot',
      label: 'Total :',
      isTotal: true,
      makeFormula: (rowMap) => {
        const base = rowMap.desc ? `I${rowMap.sub}-I${rowMap.desc}` : `I${rowMap.sub}`;
        const tr = rowMap.trans ? `+I${rowMap.trans}` : '';
        return `${base}+I${rowMap.adm}+I${rowMap.imp}+I${rowMap.util}+I${rowMap.iva}${tr}`;
      },
      result: calcTotal,
    });
  } else {
    totalsRows.push({
      key: 'desc',
      label: descGlobalPct > 0 ? `Descuento (${descGlobalPct}%):` : 'Descuento:',
      formula: descGlobalPct > 0
        ? `I${totStart}*${descGlobalPct / 100}`
        : `SUMPRODUCT(E${firstItemRow}:E${lastItemRow},F${firstItemRow}:F${lastItemRow},G${firstItemRow}:G${lastItemRow})`,
      result: finalDesc,
    });
    if (transporteVal > 0) {
      totalsRows.push({ key: 'trans', label: 'Transporte:', valueOnly: transporteVal });
    }
    totalsRows.push({
      key: 'iva',
      label: 'I.V.A. :',
      makeFormula: (rowMap) =>
        descGlobalPct > 0
          ? `(I${rowMap.sub}-I${rowMap.desc})*0.19`
          : `SUMPRODUCT(E${firstItemRow}:E${lastItemRow},F${firstItemRow}:F${lastItemRow},1-G${firstItemRow}:G${lastItemRow},H${firstItemRow}:H${lastItemRow})`,
      result: finalIva,
    });
    totalsRows.push({
      key: 'tot',
      label: 'Total :',
      isTotal: true,
      makeFormula: (rowMap) => `I${rowMap.sub}-I${rowMap.desc}+I${rowMap.iva}${rowMap.trans ? `+I${rowMap.trans}` : ''}`,
      result: calcTotal,
    });
  }

  const totEnd = totStart + totalsRows.length - 1;
  ws.mergeCells(`A${totStart}:F${totEnd}`);
  ws.getCell(`A${totStart}`).value = sonText;
  ws.getCell(`A${totStart}`).font = fontBase(9, true);
  ws.getCell(`A${totStart}`).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  const rowMap = {};
  totalsRows.forEach((tr, idx) => { rowMap[tr.key] = totStart + idx; });

  totalsRows.forEach((tr, idx) => {
    const r = totStart + idx;
    ws.getRow(r).height = 17;
    ws.mergeCells(`G${r}:H${r}`);
    ws.getCell(`G${r}`).value = tr.label;
    ws.getCell(`G${r}`).font = fontBase(9, true);
    ws.getCell(`G${r}`).alignment = { vertical: 'middle', horizontal: 'left' };

    if (tr.valueOnly !== undefined) {
      ws.getCell(`I${r}`).value = tr.valueOnly;
    } else {
      const f = tr.makeFormula ? tr.makeFormula(rowMap) : tr.formula;
      ws.getCell(`I${r}`).value = { formula: f, result: Math.round((tr.result || 0) * 100) / 100 };
    }
    ws.getCell(`I${r}`).font = fontBase(9.5, Boolean(tr.isTotal));
    ws.getCell(`I${r}`).alignment = { vertical: 'middle', horizontal: 'right' };
    ws.getCell(`I${r}`).numFmt = currencyFmt;
  });

  // ── OBSERVACION ──
  const obsRow = totEnd + 1;
  ws.mergeCells(`A${obsRow}:I${obsRow}`);
  ws.getRow(obsRow).height = 44;
  ws.getCell(`A${obsRow}`).value = orden.observaciones ? `OBSERVACION: ${orden.observaciones}` : 'OBSERVACION:';
  ws.getCell(`A${obsRow}`).font = fontBase(9, true);
  ws.getCell(`A${obsRow}`).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  // ── AREA SOLICITANTE ──
  const areaRow = obsRow + 1;
  ws.mergeCells(`A${areaRow}:I${areaRow}`);
  ws.getRow(areaRow).height = 19;
  ws.getCell(`A${areaRow}`).value = orden.area_solicitante ? `AREA SOLICITANTE: ${orden.area_solicitante}` : 'AREA SOLICITANTE:';
  ws.getCell(`A${areaRow}`).font = fontBase(9, true);
  ws.getCell(`A${areaRow}`).alignment = { vertical: 'middle', horizontal: 'left' };

  // ── Nota legal de facturación y recibo de mercancía ──
  const legalRow = areaRow + 1;
  ws.mergeCells(`A${legalRow}:I${legalRow}`);
  ws.getRow(legalRow).height = 30;
  ws.getCell(`A${legalRow}`).value =
    'Agradecemos enviar la mercancía con factura original a nombre de CREPES CARIBE S.A y anexar esta orden de compra. Además le informamos que el cierre de facturación se realiza los 25 de cada mes, despues de esta fecha por favor entregar con remisión. Nuestro horario de recibo de mercancia es desde las 07:00 a.m. hasta la 01:00 p.m.';
  ws.getCell(`A${legalRow}`).font = fontBase(7.5, true);
  ws.getCell(`A${legalRow}`).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  // ── Bloque Firma Directora Administrativa ──
  const sigSpaceRow = legalRow + 1;
  const sigNameRow = legalRow + 2;
  const sigRoleRow = legalRow + 3;
  ws.mergeCells(`A${sigSpaceRow}:I${sigSpaceRow}`);
  ws.mergeCells(`A${sigNameRow}:I${sigNameRow}`);
  ws.mergeCells(`A${sigRoleRow}:I${sigRoleRow}`);
  ws.getRow(sigSpaceRow).height = 34;
  ws.getRow(sigNameRow).height = 15;
  ws.getRow(sigRoleRow).height = 16;

  ws.getCell(`A${sigNameRow}`).value = (orden.directora_nombre || 'MARILUZ VILLARREAL VÁSQUEZ').toUpperCase();
  ws.getCell(`A${sigNameRow}`).font = fontBase(9.5, true);
  ws.getCell(`A${sigNameRow}`).alignment = { vertical: 'bottom', horizontal: 'left' };

  ws.getCell(`A${sigRoleRow}`).value = (orden.directora_cargo || 'DIRECTORA ADMINISTRATIVA').toUpperCase();
  ws.getCell(`A${sigRoleRow}`).font = fontBase(9.5, true);
  ws.getCell(`A${sigRoleRow}`).alignment = { vertical: 'top', horizontal: 'left' };

  if (orden.firma_autoriza) {
    const sigImg = resolveImageBuffer(orden.firma_autoriza);
    if (sigImg) {
      try {
        const sigId = wb.addImage({ buffer: sigImg.buffer, extension: sigImg.extension });
        ws.addImage(sigId, {
          tl: { col: 0.25, row: sigSpaceRow - 1 + 0.05 },
          ext: { width: 150, height: 48 },
        });
      } catch (e) {}
    }
  }

  // ── Pie de Aprobaciones y Documento Controlado ──
  const apprRow = sigRoleRow + 1;
  ws.mergeCells(`A${apprRow}:I${apprRow}`);
  ws.getRow(apprRow).height = 28;
  ws.getCell(`A${apprRow}`).value =
    'PREPARADO POR: Coordinadora de Compras / REVISADO POR: Dirección Logistica / APROBADO POR: Gerencia General';
  ws.getCell(`A${apprRow}`).font = fontBase(9, true);
  ws.getCell(`A${apprRow}`).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  const ctrlRow = apprRow + 1;
  ws.mergeCells(`A${ctrlRow}:I${ctrlRow}`);
  ws.getRow(ctrlRow).height = 18;
  ws.getCell(`A${ctrlRow}`).value = 'DOCUMENTO CONTROLADO';
  ws.getCell(`A${ctrlRow}`).font = fontBase(9.5, true);
  ws.getCell(`A${ctrlRow}`).alignment = { vertical: 'middle', horizontal: 'center' };

  // ======================================================
  // APLICAR BORDES FIELES AL FORMATO CONTROLADO CP-F-CWB-01
  // ======================================================
  const lastRow = ctrlRow;

  const setBorder = (r, c, spec) => {
    const cell = ws.getCell(r, c);
    cell.border = { ...(cell.border || {}), ...spec };
  };

  // 1. Marco exterior completo (A1:I{lastRow})
  for (let c = 1; c <= 9; c++) {
    setBorder(1, c, { top: med, bottom: med });
    setBorder(lastRow, c, { bottom: med });
  }
  for (let r = 1; r <= lastRow; r++) {
    setBorder(r, 1, { left: med });
    setBorder(r, 9, { right: med });
  }

  // 2. Caja de encabezado (filas 2..4)
  for (let r = 2; r <= 4; r++) {
    setBorder(r, 1, { right: med });
  }
  for (let c = 2; c <= 9; c++) {
    setBorder(2, c, { top: med, bottom: med });
    setBorder(3, c, { top: med, bottom: med });
    setBorder(4, c, { top: med, bottom: med });
  }
  setBorder(4, 1, { bottom: med });
  setBorder(4, 4, { right: med });
  setBorder(4, 7, { right: med });

  // 3. Tabla de ítems (headerRowIdx..lastItemRow)
  for (let c = 1; c <= 9; c++) {
    setBorder(headerRowIdx, c, { top: med, bottom: med });
    setBorder(lastItemRow, c, { bottom: med });
  }
  const colDividers = [3, 4, 5, 6, 7, 8]; // derecha de C, D, E, F, G, H
  for (let r = headerRowIdx; r <= lastItemRow; r++) {
    if (r > headerRowIdx && r < lastItemRow) {
      for (let c = 1; c <= 9; c++) setBorder(r, c, { bottom: thin });
    }
    colDividers.forEach((colIdx) => setBorder(r, colIdx, { right: thin }));
  }

  // 4. Bloque SON y Totales
  for (let c = 1; c <= 9; c++) {
    setBorder(totStart, c, { top: med });
    setBorder(totEnd, c, { bottom: med });
  }
  for (let r = totStart; r <= totEnd; r++) {
    setBorder(r, 6, { right: med });
    setBorder(r, 8, { right: med });
    for (let c = 7; c <= 9; c++) {
      setBorder(r, c, { top: thin, bottom: r === totEnd ? med : thin });
    }
  }

  // 5. Divisiones horizontales inferiores (Observación, Área, Nota legal, Firma, Aprobaciones, Controlado)
  [obsRow, areaRow, legalRow, sigRoleRow, apprRow, ctrlRow].forEach((r) => {
    for (let c = 1; c <= 9; c++) {
      setBorder(r, c, { bottom: med });
    }
  });

  // ======================================================
  // HOJA 2: ANEXO FOTOGRÁFICO / IMÁGENES DE ÍTEMS Y SOPORTES
  // ======================================================
  const itemImages = rawItems
    .map((it, idx) => ({ idx: idx + 1, titulo: it.descripcion || `Ítem #${idx + 1}`, url: it.imagen_url, valor: it.valor_unitario, cantidad: it.cantidad }))
    .filter((x) => Boolean(x.url));
  const extraImages = (Array.isArray(orden.anexos) ? orden.anexos : [])
    .map((an, idx) => ({ idx: idx + 1, titulo: an.nombre || `Soporte / Cotización #${idx + 1}`, url: an.url || an }))
    .filter((x) => Boolean(x.url));

  const allVisuals = [
    ...itemImages.map((x) => ({ ...x, tipo: `Ítem #${x.idx}` })),
    ...extraImages.map((x) => ({ ...x, tipo: 'Soporte / Cotización' })),
  ];

  if (allVisuals.length > 0) {
    const wsAnexo = wb.addWorksheet('Anexo Visual y Cotización', {
      views: [{ showGridLines: false }],
    });
    wsAnexo.columns = [
      { key: 'A', width: 18 },
      { key: 'B', width: 46 },
      { key: 'C', width: 22 },
      { key: 'D', width: 34 },
    ];

    wsAnexo.mergeCells('A1:D1');
    wsAnexo.getRow(1).height = 28;
    wsAnexo.getCell('A1').value = `ANEXO VISUAL — ORDEN DE COMPRA ${orden.numero_oc || ''} (${orden.proveedor_nombre || 'CREPES CARIBE S.A.'})`;
    wsAnexo.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
    wsAnexo.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3D1F14' } };
    wsAnexo.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

    let curRow = 3;
    for (const vis of allVisuals) {
      const imgData = resolveImageBuffer(vis.url);
      wsAnexo.getRow(curRow).height = 22;
      wsAnexo.mergeCells(`A${curRow}:D${curRow}`);
      wsAnexo.getCell(`A${curRow}`).value = `${vis.tipo}: ${vis.titulo}${vis.cantidad ? ` — Cant: ${vis.cantidad}` : ''}`;
      wsAnexo.getCell(`A${curRow}`).font = fontBase(10, true);
      wsAnexo.getCell(`A${curRow}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5EDE4' } };
      wsAnexo.getCell(`A${curRow}`).alignment = { vertical: 'middle', horizontal: 'left' };

      const imgRow = curRow + 1;
      wsAnexo.getRow(imgRow).height = 170;
      if (imgData) {
        try {
          const imgId = wb.addImage({ buffer: imgData.buffer, extension: imgData.extension });
          wsAnexo.addImage(imgId, {
            tl: { col: 0.2, row: imgRow - 1 + 0.1 },
            ext: { width: 280, height: 210 },
          });
        } catch (e) {}
      } else {
        wsAnexo.getCell(`A${imgRow}`).value = `(Imagen referenciada: ${vis.url})`;
      }
      curRow += 3;
    }
  }

  return wb;
}

module.exports = {
  numeroALetras,
  buildOrdenCompraWorkbook,
};
