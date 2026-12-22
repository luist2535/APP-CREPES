(() => {
  const BUFFER_MIN = 60;
  const todayStr = new Date().toISOString().slice(0, 10);

  let currentMonth = new Date();
  currentMonth.setDate(1);
  let selectedDate = todayStr;
  let monthReservas = [];
  let pendingPayload = null;

  const monthLabel = document.getElementById('month-label');
  const calDays = document.getElementById('cal-days');
  const daySlots = document.getElementById('day-slots');
  const hoursStrip = document.getElementById('hours-strip');
  const selectedDayTitle = document.getElementById('selected-day-title');
  const feedbackBox = document.getElementById('feedback-box');

  const fNombre = document.getElementById('f-nombre');
  const fEmail = document.getElementById('f-email');
  const fTitulo = document.getElementById('f-titulo');
  const fFecha = document.getElementById('f-fecha');
  const fInicio = document.getElementById('f-inicio');
  const fFin = document.getElementById('f-fin');
  const fDesc = document.getElementById('f-desc');
  const liveHint = document.getElementById('live-buffer-hint');
  const submitBtn = document.getElementById('submit-btn');

  // Modals & Lookup
  const confirmModal = document.getElementById('confirm-modal');
  const confirmSummary = document.getElementById('confirm-summary');
  const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
  const confirmOkBtn = document.getElementById('confirm-ok-btn');

  const successModal = document.getElementById('success-modal');
  const successCode = document.getElementById('success-code');
  const successDetails = document.getElementById('success-details');
  const copyCodeBtn = document.getElementById('copy-code-btn');
  const successCloseBtn = document.getElementById('success-close-btn');
  const successFlyerWrap = document.getElementById('success-flyer-wrap');
  const successFlyerImg = document.getElementById('success-flyer-img');
  const downloadFlyerBtn = document.getElementById('download-flyer-btn');
  const copyFlyerBtn = document.getElementById('copy-flyer-btn');
  let currentFlyerDataUrl = '';

  const lookupForm = document.getElementById('lookup-form');
  const lookupCode = document.getElementById('lookup-code');
  const lookupResult = document.getElementById('lookup-result');

  fFecha.min = todayStr;
  fFecha.value = selectedDate;

  function toMin(hhmm) {
    const [h, m] = (hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function fmtMin(mins) {
    const c = Math.min(24 * 60, Math.max(0, mins));
    return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
  }

  function formatHora12h(hhmm) {
    const [h, m] = (hhmm || '00:00').split(':').map(Number);
    const suf = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m || 0).padStart(2, '0')} ${suf}`;
  }

  async function buildFlyerDataUrl(fechaIso, horaIni, horaFin) {
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = '/plantilla-reserva-sala.png';
    });
    const w = img.naturalWidth || 1080;
    const h = img.naturalHeight || 1350;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const sx = w / 1080;
    const sy = h / 1350;
    const drawSegs = (segs, cx, y, size) => {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const totalW = segs.reduce((acc, s) => {
        ctx.font = `${s.italic ? 'italic' : 'normal'} ${s.bold ? '700' : '500'} ${size}px "Segoe UI", Roboto, Arial, sans-serif`;
        return acc + ctx.measureText(s.text).width;
      }, 0);
      let x = cx - totalW / 2;
      for (const s of segs) {
        ctx.font = `${s.italic ? 'italic' : 'normal'} ${s.bold ? '700' : '500'} ${size}px "Segoe UI", Roboto, Arial, sans-serif`;
        ctx.fillStyle = '#4A2C1D';
        ctx.fillText(s.text, x, y);
        x += ctx.measureText(s.text).width;
      }
    };

    drawSegs([{ text: 'Nuestra sala de juntas,', bold: false }], 540 * sx, 362 * sy, Math.round(44 * sx));
    drawSegs([{ text: 'estará reservada', bold: true, italic: true }], 540 * sx, 420 * sy, Math.round(46 * sx));

    const [, mm, dd] = (fechaIso || '').split('-').map(Number);
    ctx.fillStyle = '#3D2314';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(46 * sx)}px "Segoe UI", Roboto, Arial, sans-serif`;
    ctx.fillText(`${dd} de`, 635 * sx, 548 * sy);
    ctx.fillText(meses[(mm || 1) - 1] || '', 635 * sx, 602 * sy);

    ctx.font = `600 ${Math.round(44 * sx)}px "Segoe UI", Roboto, Arial, sans-serif`;
    ctx.fillText(`${formatHora12h(horaIni)} -`, 635 * sx, 696 * sy);
    ctx.fillText(formatHora12h(horaFin), 635 * sx, 750 * sy);

    drawSegs([{ text: 'Gracias por ayudarnos a', bold: false }], 540 * sx, 855 * sy, Math.round(35 * sx));
    drawSegs([{ text: 'cuidar ', bold: true }, { text: 'y ', bold: false }, { text: 'respetar ', bold: true }, { text: 'los', bold: false }], 540 * sx, 902 * sy, Math.round(35 * sx));
    drawSegs([{ text: 'espacios que compartimos.', bold: true }], 540 * sx, 949 * sy, Math.round(35 * sx));

    return canvas.toDataURL('image/png');
  }

  function getMonthKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showFeedback(type, msg) {
    feedbackBox.className = `alert alert-${type}`;
    feedbackBox.textContent = msg;
    feedbackBox.classList.remove('hidden');
  }

  function hasConflict(startA, endA, startB, endB) {
    return toMin(startA) < toMin(endB) + BUFFER_MIN && toMin(endA) + BUFFER_MIN > toMin(startB);
  }

  function updateLiveHint() {
    const s = fInicio.value;
    const e = fFin.value;
    if (!s || !e || s >= e) {
      liveHint.className = 'alert alert-error';
      liveHint.textContent = 'La hora de fin debe ser mayor a la hora de inicio.';
      return false;
    }
    const dayList = monthReservas.filter((r) => r.fecha === fFecha.value);
    const conflict = dayList.find((r) => hasConflict(s, e, r.hora_inicio, r.hora_fin));
    if (conflict) {
      liveHint.className = 'alert alert-error';
      liveHint.textContent = `⚠️ Cruce con "${conflict.titulo}" (${conflict.hora_inicio}–${conflict.hora_fin}, bloqueado hasta ${conflict.bloqueado_hasta}).`;
      return false;
    }
    const bufEnd = fmtMin(toMin(e) + BUFFER_MIN);
    liveHint.className = 'alert alert-warn';
    liveHint.innerHTML = `✅ Disponible. Con el margen de 1 hora, la sala quedará bloqueada hasta las <strong>${bufEnd}</strong>.`;
    return true;
  }

  async function loadMonth() {
    const mKey = getMonthKey(currentMonth);
    monthLabel.textContent = currentMonth.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    try {
      const res = await fetch(`/api/reservas?month=${encodeURIComponent(mKey)}`);
      const data = await res.json();
      monthReservas = Array.isArray(data.reservas) ? data.reservas : [];
    } catch {
      monthReservas = [];
    }
    renderCalendar();
    renderDayDetails();
    updateLiveHint();
  }

  function renderCalendar() {
    calDays.innerHTML = '';
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < startOffset; i++) {
      calDays.appendChild(document.createElement('div'));
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';
      if (dateStr === selectedDate) btn.classList.add('selected');
      if (dateStr === todayStr) btn.classList.add('today');
      if (dateStr < todayStr) btn.disabled = true;

      btn.innerHTML = `<div>${d}</div>`;
      if (monthReservas.some((r) => r.fecha === dateStr)) {
        const dot = document.createElement('div');
        dot.className = 'cal-dot';
        btn.appendChild(dot);
      }

      btn.addEventListener('click', () => {
        selectedDate = dateStr;
        fFecha.value = dateStr;
        renderCalendar();
        renderDayDetails();
        updateLiveHint();
      });

      calDays.appendChild(btn);
    }
  }

  function renderDayDetails() {
    selectedDayTitle.textContent = `Reservas del ${selectedDate}`;
    const list = monthReservas.filter((r) => r.fecha === selectedDate);

    if (list.length === 0) {
      daySlots.innerHTML = '<p class="muted" style="font-size:0.85rem;">No hay reservas para este día. ¡Todo el horario está libre!</p>';
    } else {
      daySlots.innerHTML = list
        .map(
          (r) => `
        <div class="slot-item">
          <div><strong>${r.hora_inicio} – ${r.hora_fin}</strong> · ${escapeHtml(r.titulo)}</div>
          <div class="muted" style="font-size:0.78rem;">Reservado por: ${escapeHtml(r.solicitante_nombre || 'Equipo')}</div>
          <div class="slot-buffer">🛡️ Margen +1h: bloqueada hasta las <strong>${r.bloqueado_hasta}</strong></div>
        </div>
      `
        )
        .join('');
    }

    hoursStrip.innerHTML = '';
    for (let h = 7; h <= 20; h++) {
      const hStart = h * 60;
      const hEnd = (h + 1) * 60;
      let status = 'free';
      for (const r of list) {
        const rs = toMin(r.hora_inicio);
        const re = toMin(r.hora_fin);
        const rb = re + BUFFER_MIN;
        if (hStart < re && hEnd > rs) {
          status = 'busy';
          break;
        }
        if (hStart < rb && hEnd > re) {
          status = 'buffer';
        }
      }
      const pill = document.createElement('div');
      pill.className = `hour-pill ${status}`;
      pill.textContent = `${String(h).padStart(2, '0')}:00`;
      hoursStrip.appendChild(pill);
    }
  }

  document.getElementById('prev-month').addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() - 1);
    loadMonth();
  });
  document.getElementById('next-month').addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() + 1);
    loadMonth();
  });

  [fFecha, fInicio, fFin].forEach((el) => el.addEventListener('change', () => {
    if (el === fFecha && fFecha.value) {
      selectedDate = fFecha.value;
      const [y, m] = selectedDate.split('-').map(Number);
      if (y && m && (y !== currentMonth.getFullYear() || m - 1 !== currentMonth.getMonth())) {
        currentMonth = new Date(y, m - 1, 1);
        loadMonth();
        return;
      }
      renderCalendar();
      renderDayDetails();
    }
    updateLiveHint();
  }));

  // Paso 1: Abrir modal de confirmación antes de enviar
  document.getElementById('booking-form').addEventListener('submit', (e) => {
    e.preventDefault();
    feedbackBox.classList.add('hidden');
    if (!updateLiveHint()) return;

    pendingPayload = {
      nombre: fNombre.value.trim(),
      email: fEmail.value.trim(),
      titulo: fTitulo.value.trim(),
      fecha: fFecha.value,
      hora_inicio: fInicio.value,
      hora_fin: fFin.value,
      descripcion: fDesc.value.trim(),
    };

    const bufEnd = fmtMin(toMin(pendingPayload.hora_fin) + BUFFER_MIN);
    confirmSummary.innerHTML = `
      <div><strong>📌 Reunión:</strong> ${escapeHtml(pendingPayload.titulo)}</div>
      <div><strong>📅 Fecha:</strong> ${pendingPayload.fecha}</div>
      <div><strong>⏰ Horario:</strong> ${pendingPayload.hora_inicio} a ${pendingPayload.hora_fin}</div>
      <div class="slot-buffer">🛡️ Con margen +1h queda bloqueada hasta las <strong>${bufEnd}</strong></div>
      <div style="margin-top:4px;"><strong>👤 Solicitante:</strong> ${escapeHtml(pendingPayload.nombre)}</div>
      <div><strong>📧 Correo:</strong> ${escapeHtml(pendingPayload.email)}</div>
    `;
    confirmModal.classList.remove('hidden');
  });

  confirmCancelBtn.addEventListener('click', () => {
    confirmModal.classList.add('hidden');
    pendingPayload = null;
  });

  // Paso 2: Confirmar y mostrar modal emergente de éxito con código
  confirmOkBtn.addEventListener('click', async () => {
    if (!pendingPayload) return;
    confirmOkBtn.disabled = true;
    confirmOkBtn.textContent = 'Confirmando...';
    submitBtn.disabled = true;

    try {
      const res = await fetch('/api/reservas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingPayload),
      });
      const data = await res.json();
      confirmModal.classList.add('hidden');

      if (!res.ok) {
        showFeedback('error', data.error || 'No se pudo completar la reserva.');
      } else {
        const r = data.reserva;
        successCode.textContent = r.codigo || r.id;
        successDetails.innerHTML = `
          <div><strong>📌 Reunión:</strong> ${escapeHtml(r.titulo)}</div>
          <div><strong>📅 Fecha:</strong> ${r.fecha}</div>
          <div><strong>⏰ Horario:</strong> ${r.hora_inicio} a ${r.hora_fin} (margen hasta ${r.bloqueado_hasta})</div>
          <div style="margin-top:6px; color:${data.emailSent ? '#166534' : '#92400e'};">
            ${data.emailSent
              ? `📧 Te enviamos la confirmación con este código a <strong>${escapeHtml(pendingPayload.email)}</strong>.`
              : `⚠️ Reserva guardada, pero hubo un aviso de correo: ${escapeHtml(data.emailWarning || 'revisar SMTP')}.`}
          </div>
        `;
        successModal.classList.remove('hidden');
        try {
          currentFlyerDataUrl = await buildFlyerDataUrl(r.fecha, r.hora_inicio, r.hora_fin);
          successFlyerImg.src = currentFlyerDataUrl;
          successFlyerWrap.classList.remove('hidden');
        } catch {
          successFlyerWrap.classList.add('hidden');
        }
        fTitulo.value = '';
        fDesc.value = '';
        await loadMonth();
      }
    } catch {
      confirmModal.classList.add('hidden');
      showFeedback('error', 'Error de conexión al intentar reservar.');
    } finally {
      confirmOkBtn.disabled = false;
      confirmOkBtn.textContent = 'Sí, confirmar reserva';
      submitBtn.disabled = false;
      pendingPayload = null;
    }
  });

  copyCodeBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(successCode.textContent);
      copyCodeBtn.textContent = '¡Copiado!';
      setTimeout(() => { copyCodeBtn.textContent = 'Copiar código'; }, 2000);
    } catch { /* ignore */ }
  });

  successCloseBtn.addEventListener('click', () => {
    successModal.classList.add('hidden');
  });

  // Cerrar modales con la X, clic fuera de la tarjeta o tecla Escape
  const successCloseX = document.getElementById('success-close-x');
  if (successCloseX) {
    successCloseX.addEventListener('click', () => successModal.classList.add('hidden'));
  }
  successModal.addEventListener('click', (e) => {
    if (e.target === successModal) successModal.classList.add('hidden');
  });
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) {
      confirmModal.classList.add('hidden');
      pendingPayload = null;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      successModal.classList.add('hidden');
      confirmModal.classList.add('hidden');
      pendingPayload = null;
    }
  });

  downloadFlyerBtn.addEventListener('click', () => {
    if (!currentFlyerDataUrl) return;
    const a = document.createElement('a');
    a.href = currentFlyerDataUrl;
    a.download = `Reserva_Sala_${successCode.textContent}.png`;
    a.click();
  });

  copyFlyerBtn.addEventListener('click', async () => {
    if (!currentFlyerDataUrl || !navigator.clipboard || typeof ClipboardItem === 'undefined') return;
    try {
      const res = await fetch(currentFlyerDataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copyFlyerBtn.textContent = '✅ ¡Copiada!';
      setTimeout(() => { copyFlyerBtn.textContent = '📋 Copiar para WhatsApp'; }, 2200);
    } catch { /* ignore */ }
  });

  // Consultar reserva por código
  lookupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = lookupCode.value.trim().toUpperCase();
    if (!code) return;
    lookupResult.className = 'alert alert-warn';
    lookupResult.textContent = 'Buscando reserva...';
    lookupResult.classList.remove('hidden');

    try {
      const res = await fetch(`/api/reservas?codigo=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        lookupResult.className = 'alert alert-error';
        lookupResult.textContent = data.error || 'No se encontró la reserva.';
        return;
      }
      const r = data.reserva;
      const isCancelled = r.status === 'cancelada';
      lookupResult.className = `alert ${isCancelled ? 'alert-error' : 'alert-success'}`;
      lookupResult.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <div><strong>${isCancelled ? '❌ CANCELADA' : '✅ CONFIRMADA'}</strong> · Código <strong>${escapeHtml(r.codigo)}</strong></div>
            <div style="margin-top:4px;"><strong>Reunión:</strong> ${escapeHtml(r.titulo)}</div>
            <div><strong>Fecha y hora:</strong> ${r.fecha} · ${r.hora_inicio} a ${r.hora_fin} (margen hasta ${r.bloqueado_hasta})</div>
            <div><strong>Solicitante:</strong> ${escapeHtml(r.solicitante_nombre)} ${r.email_masked ? `(${escapeHtml(r.email_masked)})` : ''}</div>
            ${isCancelled && r.cancelReason ? `<div style="margin-top:4px;"><strong>Motivo de cancelación:</strong> ${escapeHtml(r.cancelReason)}</div>` : ''}
          </div>
          ${!isCancelled ? `<button type="button" id="self-cancel-btn" class="btn" style="background:#B4372F;color:#fff;padding:8px 14px;font-size:0.82rem;white-space:nowrap;">🗑️ Cancelar esta cita</button>` : ''}
        </div>
      `;

      const selfCancelBtn = document.getElementById('self-cancel-btn');
      if (selfCancelBtn) {
        selfCancelBtn.addEventListener('click', async () => {
          if (!confirm(`¿Seguro que deseas cancelar la reserva ${r.codigo} (${r.fecha} ${r.hora_inicio}–${r.hora_fin})? Se liberará el horario inmediatamente.`)) return;
          const motivo = prompt('Motivo de la cancelación (opcional):', 'Cancelada por el solicitante') ?? '';
          selfCancelBtn.disabled = true;
          selfCancelBtn.textContent = 'Cancelando...';
          try {
            const cRes = await fetch('/api/reservas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'self_cancel', codigo: r.codigo, motivo: motivo.trim() }),
            });
            const cData = await cRes.json();
            if (!cRes.ok) {
              showFeedback('error', cData.error || 'No se pudo cancelar la reserva.');
              selfCancelBtn.disabled = false;
              selfCancelBtn.textContent = '🗑️ Cancelar esta cita';
              return;
            }
            lookupResult.className = 'alert alert-error';
            lookupResult.innerHTML = `
              <div><strong>❌ CANCELADA</strong> · Código <strong>${escapeHtml(r.codigo)}</strong></div>
              <div style="margin-top:4px;">La cita fue cancelada y el horario quedó libre nuevamente.${cData.emailSent ? ' Te enviamos confirmación al correo.' : ''}</div>
            `;
            await loadMonth();
          } catch {
            showFeedback('error', 'Error de conexión al cancelar la cita.');
            selfCancelBtn.disabled = false;
            selfCancelBtn.textContent = '🗑️ Cancelar esta cita';
          }
        });
      }
    } catch {
      lookupResult.className = 'alert alert-error';
      lookupResult.textContent = 'Error consultando el código.';
    }
  });

  loadMonth();
})();
