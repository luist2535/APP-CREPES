const MESES_LARGO = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export function formatFechaReservaFlyer(fechaIso) {
  if (!fechaIso || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) {
    return { line1: fechaIso || '', line2: '' };
  }
  const [, mm, dd] = fechaIso.split('-').map(Number);
  const mes = MESES_LARGO[(mm || 1) - 1] || '';
  return { line1: `${dd} de`, line2: mes };
}

export function formatHora12h(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const suffix = hRaw >= 12 ? 'pm' : 'am';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw || 0).padStart(2, '0')} ${suffix}`;
}

function drawStyledLine(ctx, segments, centerX, y, baseFontSize) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const measureSeg = (seg) => {
    const style = seg.italic ? 'italic' : 'normal';
    const weight = seg.bold ? '700' : '500';
    ctx.font = `${style} ${weight} ${baseFontSize}px "Segoe UI", Roboto, Arial, sans-serif`;
    return ctx.measureText(seg.text).width;
  };

  const totalW = segments.reduce((acc, s) => acc + measureSeg(s), 0);
  let cursorX = centerX - totalW / 2;

  for (const seg of segments) {
    const style = seg.italic ? 'italic' : 'normal';
    const weight = seg.bold ? '700' : '500';
    ctx.font = `${style} ${weight} ${baseFontSize}px "Segoe UI", Roboto, Arial, sans-serif`;
    ctx.fillStyle = '#4A2C1D';
    ctx.fillText(seg.text, cursorX, y);
    cursorX += ctx.measureText(seg.text).width;
  }
}

/**
 * Genera la imagen PNG oficial de reserva de Sala de Juntas sobre la plantilla
 * /images/plantilla-reserva-sala.png (1080 x 1350).
 */
export async function generateSalaReservaFlyer({
  fecha,
  hora_inicio,
  hora_fin,
  templateUrl = '/images/plantilla-reserva-sala.png',
}) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo cargar la plantilla de reserva.'));
    el.src = templateUrl;
  });

  const w = img.naturalWidth || 1080;
  const h = img.naturalHeight || 1350;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.drawImage(img, 0, 0, w, h);

  // Escala relativa por si cambia resolución
  const sx = w / 1080;
  const sy = h / 1350;

  // 1. Encabezado dentro del recuadro beige
  drawStyledLine(ctx, [{ text: 'Nuestra sala de juntas,', bold: false }], 540 * sx, 362 * sy, Math.round(44 * sx));
  drawStyledLine(ctx, [{ text: 'estará reservada', bold: true, italic: true }], 540 * sx, 420 * sy, Math.round(46 * sx));

  // 2. Fecha al lado del ícono de calendario
  const { line1, line2 } = formatFechaReservaFlyer(fecha);
  ctx.fillStyle = '#3D2314';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(46 * sx)}px "Segoe UI", Roboto, Arial, sans-serif`;
  if (line2) {
    ctx.fillText(line1, 635 * sx, 548 * sy);
    ctx.fillText(line2, 635 * sx, 602 * sy);
  } else {
    ctx.fillText(line1, 635 * sx, 575 * sy);
  }

  // 3. Hora al lado del ícono de reloj (formato 12h)
  const hIni = formatHora12h(hora_inicio);
  const hFin = formatHora12h(hora_fin);
  ctx.font = `600 ${Math.round(44 * sx)}px "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.fillText(`${hIni} -`, 635 * sx, 696 * sy);
  ctx.fillText(hFin, 635 * sx, 750 * sy);

  // 4. Mensaje inferior dentro del recuadro beige
  drawStyledLine(ctx, [{ text: 'Gracias por ayudarnos a', bold: false }], 540 * sx, 855 * sy, Math.round(35 * sx));
  drawStyledLine(
    ctx,
    [
      { text: 'cuidar ', bold: true },
      { text: 'y ', bold: false },
      { text: 'respetar ', bold: true },
      { text: 'los', bold: false },
    ],
    540 * sx,
    902 * sy,
    Math.round(35 * sx)
  );
  drawStyledLine(ctx, [{ text: 'espacios que compartimos.', bold: true }], 540 * sx, 949 * sy, Math.round(35 * sx));

  return canvas.toDataURL('image/png');
}

export async function copyFlyerPngToClipboard(dataUrl) {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}
