(function () {
  const loadingBox = document.getElementById('loading-box');
  const errorBox = document.getElementById('error-box');
  const errorTitle = document.getElementById('error-title');
  const errorMsg = document.getElementById('error-msg');
  const signedBox = document.getElementById('signed-box');
  const signedAtEl = document.getElementById('signed-at');
  const actaBox = document.getElementById('acta-box');
  const pageTitle = document.getElementById('page-title');
  const pageSubtitle = document.getElementById('page-subtitle');
  const signCardTitle = document.getElementById('sign-card-title');
  const entregaFields = document.getElementById('entrega-fields');
  const entregaNombreInput = document.getElementById('entrega-nombre');
  const entregaCedulaInput = document.getElementById('entrega-cedula');

  const receptorInfo = document.getElementById('receptor-info');
  const equiposCount = document.getElementById('equipos-count');
  const equiposBody = document.getElementById('equipos-body');
  const obsCard = document.getElementById('obs-card');
  const obsText = document.getElementById('obs-text');

  // Main signature preview & trigger
  const openSignModalBtn = document.getElementById('open-sign-modal-btn');
  const openModalEditBtn = document.getElementById('open-modal-edit-btn');
  const removeSigBtn = document.getElementById('remove-sig-btn');
  const sigPreviewBox = document.getElementById('sig-preview-box');
  const sigPreviewImg = document.getElementById('sig-preview-img');
  const submitBtn = document.getElementById('submit-btn');
  const submitError = document.getElementById('submit-error');

  // Modal elements
  const signModal = document.getElementById('sign-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const cancelModalBtn = document.getElementById('cancel-modal-btn');
  const confirmSignBtn = document.getElementById('confirm-sign-btn');
  const clearBtn = document.getElementById('clear-btn');
  const modalError = document.getElementById('modal-error');
  const canvas = document.getElementById('signature-canvas');
  const uploadInput = document.getElementById('upload-input');
  const uploadPreviewWrap = document.getElementById('upload-preview-wrap');
  const uploadPreview = document.getElementById('upload-preview');

  let mode = 'draw';
  let role = 'recibe';
  let hasDrawn = false;
  let uploadedDataUrl = '';
  let confirmedSignature = '';
  let isDrawing = false;
  let savedScrollY = 0;

  function getToken() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('token')) return params.get('token').trim();
    const match = window.location.pathname.match(/\/firmar\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]).trim() : '';
  }

  const token = getToken();

  function showError(title, message) {
    loadingBox.classList.add('hidden');
    actaBox.classList.add('hidden');
    signedBox.classList.add('hidden');
    errorTitle.textContent = title;
    errorMsg.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function showSigned(dateIso) {
    loadingBox.classList.add('hidden');
    actaBox.classList.add('hidden');
    errorBox.classList.add('hidden');
    closeModal();
    if (dateIso) {
      signedAtEl.textContent = 'Fecha de firma: ' + new Date(dateIso).toLocaleString('es-CO');
    }
    signedBox.classList.remove('hidden');
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function renderActa(acta, currentRole) {
    role = currentRole === 'entrega' ? 'entrega' : 'recibe';
    if (role === 'entrega') {
      pageTitle.textContent = 'Firma Remota — Quien Entrega';
      pageSubtitle.textContent = 'Verifica el acta, ingresa tus datos y registra tu firma como responsable de la entrega.';
      signCardTitle.textContent = '✍️ Firma de Quien Entrega';
      entregaFields.classList.remove('hidden');
      if (acta.nombre_entrega) entregaNombreInput.value = acta.nombre_entrega;
      if (acta.cedula_entrega) entregaCedulaInput.value = acta.cedula_entrega;
    } else {
      pageTitle.textContent = 'Firma Remota de Recepción';
      pageSubtitle.textContent = 'Revisa los equipos asignados y registra tu firma para confirmar la entrega.';
      signCardTitle.textContent = '✍️ Firma de Quien Recibe';
      entregaFields.classList.add('hidden');
    }
    const fields = [
      ['Fecha', acta.fecha || '—'],
      ['Nombre', acta.quien_recibe || '—'],
      ['Cédula', acta.cedula_recibe || '—'],
      ['Cargo', acta.cargo || '—'],
      ['Área', acta.area || '—'],
      ['Ciudad', acta.ciudad || '—'],
      ['Ubicación', acta.tipo_ubicacion === 'oficinas' ? 'Oficinas' : 'PDV'],
    ];

    receptorInfo.innerHTML = fields
      .map(([k, v]) => `<div class="info-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`)
      .join('');

    const equipos = Array.isArray(acta.equipos_lista) ? acta.equipos_lista : [];
    equiposCount.textContent = String(equipos.length);
    equiposBody.innerHTML = equipos
      .map((eq, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${escapeHtml(eq.descripcion || '')}</td>
          <td>${escapeHtml(eq.tipo || '')}</td>
          <td>${escapeHtml(eq.placa || '')}</td>
          <td>${escapeHtml(eq.marca || '')}</td>
          <td>${escapeHtml(eq.modelo || '')}</td>
          <td>${escapeHtml(eq.serie || '')}</td>
        </tr>
      `)
      .join('');

    if (acta.observaciones && acta.observaciones.trim()) {
      obsText.textContent = acta.observaciones;
      obsCard.classList.remove('hidden');
    }

    loadingBox.classList.add('hidden');
    actaBox.classList.remove('hidden');
  }

  function initCanvas() {
    const parent = canvas.parentElement;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 2, 3);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.clearRect(0, 0, rect.width, rect.height);
    hasDrawn = false;
  }

  function openModal() {
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.style.top = `-${savedScrollY}px`;
    document.body.classList.add('modal-open');
    modalError.classList.add('hidden');
    signModal.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (mode === 'draw') {
        initCanvas();
      }
    });
  }

  function closeModal() {
    if (signModal.classList.contains('hidden')) return;
    signModal.classList.add('hidden');
    document.body.classList.remove('modal-open');
    document.body.style.top = '';
    window.scrollTo(0, savedScrollY);
  }

  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  // Pointer Events: evita que el celular haga scroll o pierda el trazo
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(pos.x + 0.01, pos.y + 0.01);
    ctx.stroke();
    isDrawing = true;
    hasDrawn = true;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = canvas.getContext('2d');
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  });

  function stopPointer(e) {
    if (!isDrawing) return;
    isDrawing = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }

  canvas.addEventListener('pointerup', stopPointer);
  canvas.addEventListener('pointercancel', stopPointer);

  openSignModalBtn.addEventListener('click', openModal);
  openModalEditBtn.addEventListener('click', openModal);
  closeModalBtn.addEventListener('click', closeModal);
  cancelModalBtn.addEventListener('click', closeModal);

  removeSigBtn.addEventListener('click', () => {
    confirmedSignature = '';
    sigPreviewImg.src = '';
    sigPreviewBox.classList.add('hidden');
    openSignModalBtn.classList.remove('hidden');
    submitBtn.disabled = true;
  });

  clearBtn.addEventListener('click', () => {
    modalError.classList.add('hidden');
    if (mode === 'draw') {
      initCanvas();
    } else {
      uploadedDataUrl = '';
      uploadInput.value = '';
      uploadPreviewWrap.classList.add('hidden');
    }
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      modalError.classList.add('hidden');
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('draw-panel').classList.toggle('hidden', mode !== 'draw');
      document.getElementById('upload-panel').classList.toggle('hidden', mode !== 'upload');
      if (mode === 'draw' && !hasDrawn) {
        requestAnimationFrame(initCanvas);
      }
    });
  });

  uploadInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const temp = document.createElement('canvas');
        const maxW = 600;
        const scale = img.width > maxW ? maxW / img.width : 1;
        temp.width = Math.round(img.width * scale);
        temp.height = Math.round(img.height * scale);
        const ctx = temp.getContext('2d');
        ctx.drawImage(img, 0, 0, temp.width, temp.height);
        const imgData = ctx.getImageData(0, 0, temp.width, temp.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
            d[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        uploadedDataUrl = temp.toDataURL('image/png');
        uploadPreview.src = uploadedDataUrl;
        uploadPreviewWrap.classList.remove('hidden');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  function trimCanvas(source) {
    const ctx = source.getContext('2d');
    const w = source.width;
    const h = source.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    let top = h, bottom = 0, left = w, right = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 0) {
          if (y < top) top = y;
          if (y > bottom) bottom = y;
          if (x < left) left = x;
          if (x > right) right = x;
        }
      }
    }
    if (top > bottom || left > right) return null;
    const pad = 12;
    top = Math.max(0, top - pad);
    left = Math.max(0, left - pad);
    bottom = Math.min(h - 1, bottom + pad);
    right = Math.min(w - 1, right + pad);
    const out = document.createElement('canvas');
    out.width = right - left + 1;
    out.height = bottom - top + 1;
    out.getContext('2d').drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  confirmSignBtn.addEventListener('click', () => {
    modalError.classList.add('hidden');
    let dataUrl = '';
    if (mode === 'draw') {
      if (!hasDrawn) {
        modalError.textContent = 'Por favor dibuja tu firma en el recuadro.';
        modalError.classList.remove('hidden');
        return;
      }
      dataUrl = trimCanvas(canvas) || '';
      if (!dataUrl) {
        modalError.textContent = 'El recuadro de firma está vacío.';
        modalError.classList.remove('hidden');
        return;
      }
    } else {
      if (!uploadedDataUrl) {
        modalError.textContent = 'Por favor selecciona una imagen de tu firma.';
        modalError.classList.remove('hidden');
        return;
      }
      dataUrl = uploadedDataUrl;
    }

    confirmedSignature = dataUrl;
    sigPreviewImg.src = dataUrl;
    sigPreviewBox.classList.remove('hidden');
    openSignModalBtn.classList.add('hidden');
    submitBtn.disabled = false;
    submitError.classList.add('hidden');
    closeModal();
  });

  submitBtn.addEventListener('click', async () => {
    submitError.classList.add('hidden');
    if (!confirmedSignature) {
      submitError.textContent = 'Primero debes registrar tu firma.';
      submitError.classList.remove('hidden');
      return;
    }

    let payload = { token, firmaRecibe: confirmedSignature };
    if (role === 'entrega') {
      const nombreEntrega = (entregaNombreInput.value || '').trim();
      const cedulaEntrega = (entregaCedulaInput.value || '').trim();
      if (!nombreEntrega || !cedulaEntrega) {
        submitError.textContent = 'Por favor ingresa tu nombre completo y cédula antes de enviar.';
        submitError.classList.remove('hidden');
        return;
      }
      payload = { token, nombreEntrega, cedulaEntrega, firmaEntrega: confirmedSignature };
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Enviando firma...';

    try {
      const res = await fetch('/api/public-acta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la firma');
      showSigned(data.signedAt);
    } catch (err) {
      submitError.textContent = err.message;
      submitError.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Enviar Firma';
    }
  });

  async function init() {
    if (!token) {
      showError('Enlace incompleto', 'Falta el código de verificación del acta en la URL.');
      return;
    }

    try {
      const res = await fetch('/api/public-acta?token=' + encodeURIComponent(token));
      const data = await res.json();
      if (!res.ok) {
        showError('Enlace no disponible', data.error || 'No se pudo cargar el acta.');
        return;
      }
      if (data.status === 'signed') {
        showSigned(data.signedAt);
        return;
      }
      renderActa(data.acta, data.role);
    } catch {
      showError('Error de conexión', 'No pudimos comunicarnos con el servidor. Intenta de nuevo.');
    }
  }

  init();
})();
