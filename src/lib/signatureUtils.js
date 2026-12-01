/**
 * Utilidades cliente para procesar firmas digitales en formato PNG transparente,
 * eliminar fondos blancos opcionalmente y recortar márgenes vacíos.
 */

export function trimSignatureCanvas(sourceCanvas, pad = 10) {
  if (!sourceCanvas) return '';
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (!w || !h) return '';

  const ctx = sourceCanvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, w, h).data;

  let top = h;
  let left = w;
  let right = 0;
  let bottom = 0;
  let foundInk = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = imgData[(y * w + x) * 4 + 3];
      if (alpha > 12) {
        foundInk = true;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }

  if (!foundInk) {
    return '';
  }

  top = Math.max(0, top - pad);
  left = Math.max(0, left - pad);
  bottom = Math.min(h - 1, bottom + pad);
  right = Math.min(w - 1, right + pad);

  const trimW = Math.max(1, right - left + 1);
  const trimH = Math.max(1, bottom - top + 1);

  const trimmed = document.createElement('canvas');
  trimmed.width = trimW;
  trimmed.height = trimH;
  const tCtx = trimmed.getContext('2d');
  tCtx.drawImage(sourceCanvas, left, top, trimW, trimH, 0, 0, trimW, trimH);

  return trimmed.toDataURL('image/png');
}

/**
 * Procesa un archivo de imagen (PNG transparente o imagen sobre papel claro)
 * y devuelve un Data URL `data:image/png;base64,...` optimizado y con transparencia.
 *
 * @param {File} file - Archivo seleccionado o arrastrado por el usuario
 * @param {object} [options]
 * @param {boolean} [options.removeWhiteBg=true] - Convierte fondos blancos/claros en transparente conservando trazos
 * @param {number} [options.maxWidth=680]
 * @param {number} [options.maxHeight=260]
 * @returns {Promise<string>} Data URL PNG transparente
 */
export function processSignatureImageFile(file, options = {}) {
  const { removeWhiteBg = true, maxWidth = 680, maxHeight = 260 } = options;

  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No se seleccionó ningún archivo.'));
      return;
    }

    if (!file.type.startsWith('image/')) {
      reject(new Error('Por favor selecciona una imagen válida (PNG transparente, WEBP o JPG).'));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('El archivo de firma no debe superar los 5 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo de imagen está dañado o no es compatible.'));
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) {
            reject(new Error('Dimensiones de imagen no válidas.'));
            return;
          }

          const ratio = Math.min(1, maxWidth / w, maxHeight / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          if (removeWhiteBg) {
            const imageData = ctx.getImageData(0, 0, w, h);
            const data = imageData.data;

            // Detectar si la imagen ya trae canal alfa real (ej. PNG transparente nativo)
            let transparentPixels = 0;
            const totalPixels = w * h;
            for (let i = 3; i < data.length; i += 16) {
              if (data[i] < 200) transparentPixels++;
            }
            const alreadyTransparent = transparentPixels > (totalPixels / 4) * 0.08;

            // Si no tenía transparencia (o tiene fondo blanco sólido), convertir blanco/papel claro a alfa transparente suave
            if (!alreadyTransparent) {
              for (let i = 0; i < data.length; i += 4) {
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const a = data[i + 3];
                if (a === 0) continue;

                // Luminancia perceptual
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                if (lum >= 240) {
                  data[i + 3] = 0; // Blanco puro -> 100% transparente
                } else if (lum >= 205) {
                  // Transición suave en bordes (anti-aliasing)
                  const factor = (240 - lum) / 35;
                  data[i + 3] = Math.round(a * factor);
                }
              }
              ctx.putImageData(imageData, 0, 0);
            }
          }

          const trimmedUrl = trimSignatureCanvas(canvas, 8);
          if (!trimmedUrl) {
            reject(new Error('La imagen parece estar completamente en blanco o vacía.'));
            return;
          }

          resolve(trimmedUrl);
        } catch (err) {
          reject(new Error('Error procesando la firma: ' + (err.message || 'desconocido')));
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}
