function getNetlifyConfig() {
  const portalUrl = (process.env.REMOTE_SIGN_PORTAL_URL || '').trim().replace(/\/+$/, '');
  const secret = (process.env.REMOTE_SIGN_SECRET || '').trim();
  return { portalUrl, secret };
}

const SALA_JUNTAS_PDV_ID = 9; // Oficinas Administrativas

async function pushLocalSlotsToNetlify(db) {
  const { portalUrl, secret } = getNetlifyConfig();
  if (!portalUrl || !secret) return { ok: false, skipped: true };

  const today = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  const rows = db.prepare(`
    SELECT e.id, e.fecha, e.hora_inicio, e.hora_fin, e.titulo, u.nombre as solicitante_nombre
    FROM eventos_calendario e
    LEFT JOIN users u ON e.user_id = u.id
    WHERE (e.pdv_id = ? OR e.tipo_evento = 'sala_juntas')
      AND e.fecha >= ?
      AND e.estado != 'cancelado'
    ORDER BY e.fecha ASC, e.hora_inicio ASC
  `).all(SALA_JUNTAS_PDV_ID, today);

  const slots = rows.map((r) => ({
    id: `local-${r.id}`,
    fecha: r.fecha,
    hora_inicio: r.hora_inicio,
    hora_fin: r.hora_fin,
    titulo: r.titulo,
    solicitante_nombre: r.solicitante_nombre || 'Equipo interno',
    source: 'local',
  }));

  const res = await fetch(`${portalUrl}/api/reservas`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-relay-secret': secret,
    },
    body: JSON.stringify({ action: 'sync_calendar', slots }),
    signal: AbortSignal.timeout(8000),
  });

  return { ok: res.ok, count: slots.length };
}

async function syncNetlifyReservas(db, fallbackUserId = 1) {
  const { portalUrl, secret } = getNetlifyConfig();
  if (!portalUrl || !secret) {
    return { ok: false, skipped: true, imported: 0, portalBookingUrl: null };
  }

  let imported = 0;

  try {
    const res = await fetch(`${portalUrl}/api/reservas?action=pending`, {
      headers: { 'x-relay-secret': secret },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const data = await res.json();
      const pending = Array.isArray(data.pending) ? data.pending : [];
      const importedIds = [];

      for (const item of pending) {
        const extKey = `netlify-${item.id}`;
        const exists = db.prepare('SELECT id FROM eventos_calendario WHERE outlook_id = ?').get(extKey);
        if (!exists) {
          const codeTag = item.codigo ? `[${item.codigo}] ` : '';
          const desc = `[Reserva Externa ${item.codigo || ''} - ${item.solicitante_nombre} (${item.solicitante_email || ''})] ${item.descripcion || ''}`.trim();
          db.prepare(`
            INSERT INTO eventos_calendario (pdv_id, user_id, area_id, titulo, descripcion, fecha, hora_inicio, hora_fin, tipo_evento, outlook_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            SALA_JUNTAS_PDV_ID,
            fallbackUserId,
            1, // Operaciones
            `[Sala] ${codeTag}${item.titulo}`,
            desc,
            item.fecha,
            item.hora_inicio,
            item.hora_fin,
            'sala_juntas',
            extKey
          );
          imported++;
        }
        importedIds.push(item.id);
      }

      if (importedIds.length > 0) {
        await fetch(`${portalUrl}/api/reservas`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-relay-secret': secret,
          },
          body: JSON.stringify({ action: 'mark_synced', ids: importedIds }),
          signal: AbortSignal.timeout(8000),
        });
      }
    }
  } catch (err) {
    console.warn('Error sincronizando reservas pendientes de Netlify:', err.message);
  }

  // Sincronizar cancelaciones hechas por ticket en Netlify hacia el calendario local
  try {
    const cRes = await fetch(`${portalUrl}/api/reservas?action=cancelled`, {
      headers: { 'x-relay-secret': secret },
      signal: AbortSignal.timeout(8000),
    });
    if (cRes.ok) {
      const cData = await cRes.json();
      const cancelledList = Array.isArray(cData.cancelled) ? cData.cancelled : [];
      for (const item of cancelledList) {
        if (item.id) {
          db.prepare('DELETE FROM eventos_calendario WHERE outlook_id = ?').run(`netlify-${item.id}`);
        }
      }
    }
  } catch (err) {
    console.warn('Error sincronizando cancelaciones de Netlify:', err.message);
  }

  try {
    await pushLocalSlotsToNetlify(db);
  } catch (err) {
    console.warn('Error enviando franjas locales a Netlify:', err.message);
  }

  return {
    ok: true,
    imported,
    portalBookingUrl: `${portalUrl}/reservar`,
  };
}

async function cancelNetlifyReserva({ id, codigo, motivo }) {
  const { portalUrl, secret } = getNetlifyConfig();
  if (!portalUrl || !secret) return { ok: false, skipped: true };

  const res = await fetch(`${portalUrl}/api/reservas`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-relay-secret': secret,
    },
    body: JSON.stringify({
      action: 'cancel_reserva',
      id: id || '',
      codigo: codigo || '',
      motivo: motivo || 'Cancelada por el administrador',
    }),
    signal: AbortSignal.timeout(10000),
  });

  return res.json().catch(() => ({ ok: res.ok }));
}

module.exports = {
  SALA_JUNTAS_PDV_ID,
  pushLocalSlotsToNetlify,
  syncNetlifyReservas,
  cancelNetlifyReserva,
};
