import { getStore } from '@netlify/blobs';
import nodemailer from 'nodemailer';
import type { Config, Context } from '@netlify/functions';

const STORE_NAME = 'sala-juntas-reservas';
const BUFFER_MINUTES = 60; // 1 hora adicional de margen después de cada reserva

interface BookingSlot {
  id: string;
  codigo?: string;
  status?: 'confirmada' | 'cancelada';
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  titulo: string;
  solicitante_nombre: string;
  solicitante_email?: string;
  descripcion?: string;
  source: 'local' | 'netlify';
  synced?: boolean;
  createdAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isAuthorized(req: Request): boolean {
  const expected = Netlify.env.get('REMOTE_SIGN_SECRET');
  if (!expected) return false;
  const provided = req.headers.get('x-relay-secret');
  return Boolean(provided && provided === expected);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutes(mins: number): string {
  const clamped = Math.min(24 * 60, Math.max(0, mins));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function generateBookingCode(existing: BookingSlot[]): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const used = new Set(existing.map((b) => (b.codigo || '').toUpperCase()));
  for (let attempt = 0; attempt < 20; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const code = `SALA-${suffix}`;
    if (!used.has(code)) return code;
  }
  return `SALA-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

function maskEmail(email?: string): string {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function hasConflictWithBuffer(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
  bufferMin = BUFFER_MINUTES
): boolean {
  const a0 = toMinutes(startA);
  const a1 = toMinutes(endA) + bufferMin;
  const b0 = toMinutes(startB);
  const b1 = toMinutes(endB) + bufferMin;
  return a0 < b1 && a1 > b0;
}

function createTransporter() {
  const host = (Netlify.env.get('SMTP_HOST') || 'smtp.gmail.com').trim();
  const port = parseInt(Netlify.env.get('SMTP_PORT') || '587', 10);
  const user = (Netlify.env.get('SMTP_USER') || '').trim();
  const pass = (Netlify.env.get('SMTP_PASS') || '').trim();
  if (!user || !pass) return null;
  return {
    user,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    }),
  };
}

async function sendConfirmationEmail(booking: BookingSlot): Promise<{ sent: boolean; error?: string }> {
  const smtp = createTransporter();
  if (!smtp || !booking.solicitante_email) {
    return { sent: false, error: 'SMTP no configurado en Netlify' };
  }

  const bufferEnd = formatMinutes(toMinutes(booking.hora_fin) + BUFFER_MINUTES);
  const codigo = booking.codigo || booking.id;

  const html = `
    <div style="font-family: Arial, sans-serif; color: #2C1810; max-width: 580px; margin: 0 auto; border: 1px solid #E5D8CC; border-radius: 12px; overflow: hidden; background: #FFFFFF;">
      <div style="background-color: #3D2314; padding: 20px; text-align: center; color: #FFFFFF;">
        <h2 style="margin: 0; color: #E8DDD4; font-size: 20px;">Reserva Confirmada - Sala de Juntas</h2>
        <p style="margin: 6px 0 0; font-size: 13px; color: #D1C7BD;">Crepes en Punto - Oficinas Administrativas</p>
      </div>
      <div style="padding: 22px; font-size: 14px; line-height: 1.6;">
        <p>Hola <strong>${booking.solicitante_nombre}</strong>,</p>
        <p>Tu reserva de la <strong>Sala de Juntas</strong> ha quedado registrada.</p>
        <div style="background: #FEF3C7; border: 1px dashed #B45309; border-radius: 10px; padding: 12px; text-align: center; margin: 14px 0;">
          <div style="font-size: 12px; color: #92400E; text-transform: uppercase; font-weight: bold;">Codigo de Reserva</div>
          <div style="font-size: 22px; font-weight: bold; color: #3D2314; letter-spacing: 2px; margin-top: 2px;">${codigo}</div>
        </div>
        <div style="background: #FAF6F0; border: 1px solid #E5D8CC; border-radius: 10px; padding: 14px 16px; margin: 14px 0;">
          <p style="margin: 4px 0;"><strong>Reunion:</strong> ${booking.titulo}</p>
          <p style="margin: 4px 0;"><strong>Fecha:</strong> ${booking.fecha}</p>
          <p style="margin: 4px 0;"><strong>Horario reservado:</strong> ${booking.hora_inicio} a ${booking.hora_fin}</p>
          <p style="margin: 4px 0; color: #7C2D12;"><strong>Margen automatico (+1h):</strong> Bloqueada hasta las ${bufferEnd} para evitar cruces</p>
          ${booking.descripcion ? `<p style="margin: 4px 0;"><strong>Notas:</strong> ${booking.descripcion}</p>` : ''}
        </div>
        <p style="font-size: 12px; color: #6B7280;">Puedes consultar el estado de tu reserva ingresando tu codigo <strong>${codigo}</strong> en el portal de reservas.</p>
      </div>
    </div>
  `;

  const text = [
    `Hola ${booking.solicitante_nombre},`,
    '',
    'Tu reserva de la Sala de Juntas (Oficinas Administrativas) ha quedado registrada:',
    `- Codigo de reserva: ${codigo}`,
    `- Reunion: ${booking.titulo}`,
    `- Fecha: ${booking.fecha}`,
    `- Horario: ${booking.hora_inicio} a ${booking.hora_fin}`,
    `- Margen automatico (+1h): Bloqueada hasta las ${bufferEnd} para evitar cruces`,
    booking.descripcion ? `- Notas: ${booking.descripcion}` : '',
    '',
    'Guarda este codigo para consultar el estado de tu reserva en el portal.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    await smtp.transporter.sendMail({
      from: `"Crepes en Punto" <${smtp.user}>`,
      replyTo: smtp.user,
      to: booking.solicitante_email,
      subject: `Reserva Sala de Juntas [${codigo}] (${booking.fecha} ${booking.hora_inicio}-${booking.hora_fin}): ${booking.titulo}`,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : 'Error SMTP' };
  }
}

async function sendCancellationEmail(booking: BookingSlot, motivo: string, byUser = false): Promise<{ sent: boolean; error?: string }> {
  const smtp = createTransporter();
  if (!smtp || !booking.solicitante_email) {
    return { sent: false, error: 'SMTP no configurado o sin correo' };
  }

  const codigo = booking.codigo || booking.id;
  const actorText = byUser
    ? 'Te confirmamos que tu reserva de la <strong>Sala de Juntas</strong> ha sido <strong>cancelada</strong> según tu solicitud.'
    : 'Te informamos que tu reserva de la <strong>Sala de Juntas</strong> ha sido <strong>cancelada</strong> por el administrador.';
  const html = `
    <div style="font-family: Arial, sans-serif; color: #2C1810; max-width: 580px; margin: 0 auto; border: 1px solid #FECACA; border-radius: 12px; overflow: hidden; background: #FFFFFF;">
      <div style="background-color: #991B1B; padding: 20px; text-align: center; color: #FFFFFF;">
        <h2 style="margin: 0; font-size: 20px;">Reserva Cancelada - Sala de Juntas</h2>
        <p style="margin: 6px 0 0; font-size: 13px; color: #FEE2E2;">Crepes en Punto - Oficinas Administrativas</p>
      </div>
      <div style="padding: 22px; font-size: 14px; line-height: 1.6;">
        <p>Hola <strong>${booking.solicitante_nombre}</strong>,</p>
        <p>${actorText}</p>
        <div style="background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px; padding: 14px 16px; margin: 14px 0;">
          <p style="margin: 4px 0;"><strong>Codigo:</strong> ${codigo}</p>
          <p style="margin: 4px 0;"><strong>Reunion:</strong> ${booking.titulo}</p>
          <p style="margin: 4px 0;"><strong>Fecha y hora original:</strong> ${booking.fecha} de ${booking.hora_inicio} a ${booking.hora_fin}</p>
          <p style="margin: 4px 0;"><strong>Motivo:</strong> ${motivo}</p>
        </div>
        <p style="font-size: 12px; color: #6B7280;">Si necesitas reagendar, puedes ingresar nuevamente al portal de reservas para elegir otro horario disponible.</p>
      </div>
    </div>
  `;

  const text = [
    `Hola ${booking.solicitante_nombre},`,
    '',
    'Te informamos que tu reserva de la Sala de Juntas ha sido cancelada por el administrador.',
    `- Codigo: ${codigo}`,
    `- Reunion: ${booking.titulo}`,
    `- Fecha y hora original: ${booking.fecha} de ${booking.hora_inicio} a ${booking.hora_fin}`,
    `- Motivo: ${motivo}`,
  ].join('\n');

  try {
    await smtp.transporter.sendMail({
      from: `"Crepes en Punto" <${smtp.user}>`,
      replyTo: smtp.user,
      to: booking.solicitante_email,
      subject: `Reserva Cancelada [${codigo}] - Sala de Juntas (${booking.fecha})`,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : 'Error SMTP' };
  }
}

async function getStoreData(store: ReturnType<typeof getStore>) {
  const localSlots = ((await store.get('local-slots', { type: 'json' })) as BookingSlot[] | null) || [];
  const netlifyBookings = ((await store.get('netlify-bookings', { type: 'json' })) as BookingSlot[] | null) || [];
  return { localSlots, netlifyBookings };
}

function mergePublicSlots(localSlots: BookingSlot[], netlifyBookings: BookingSlot[]): BookingSlot[] {
  const activeLocal = localSlots.filter((ls) => ls.status !== 'cancelada');
  const merged: BookingSlot[] = [...activeLocal];
  for (const nb of netlifyBookings) {
    if (nb.status === 'cancelada') continue;
    const alreadyInLocal = activeLocal.some(
      (ls) => ls.fecha === nb.fecha && ls.hora_inicio === nb.hora_inicio && ls.hora_fin === nb.hora_fin
    );
    if (!nb.synced && !alreadyInLocal) {
      merged.push(nb);
    }
  }
  return merged.sort((a, b) => (a.fecha === b.fecha ? a.hora_inicio.localeCompare(b.hora_inicio) : a.fecha.localeCompare(b.fecha)));
}

export default async (req: Request, _context: Context) => {
  const store = getStore(STORE_NAME);
  const url = new URL(req.url);
  const action = url.searchParams.get('action');

  if (req.method === 'GET') {
    const { localSlots, netlifyBookings } = await getStoreData(store);

    // Consulta pública por código de reserva
    const codigoParam = (url.searchParams.get('codigo') || '').trim().toUpperCase();
    if (codigoParam) {
      const found =
        netlifyBookings.find((b) => (b.codigo || '').toUpperCase() === codigoParam) ||
        localSlots.find((b) => (b.codigo || '').toUpperCase() === codigoParam);

      if (!found) {
        return json({ error: `No se encontró ninguna reserva con el código "${codigoParam}".` }, 404);
      }

      return json({
        reserva: {
          codigo: found.codigo || codigoParam,
          status: found.status || 'confirmada',
          fecha: found.fecha,
          hora_inicio: found.hora_inicio,
          hora_fin: found.hora_fin,
          bloqueado_hasta: formatMinutes(toMinutes(found.hora_fin) + BUFFER_MINUTES),
          titulo: found.titulo,
          solicitante_nombre: found.solicitante_nombre,
          email_masked: maskEmail(found.solicitante_email),
          descripcion: found.descripcion || '',
          cancelReason: found.cancelReason || null,
          cancelledAt: found.cancelledAt || null,
        },
      });
    }

    // Endpoint privado para que APP-CREPES descargue reservas nuevas
    if (action === 'pending') {
      if (!isAuthorized(req)) return json({ error: 'No autorizado' }, 401);
      const pending = netlifyBookings.filter((b) => !b.synced && b.status !== 'cancelada');
      return json({ pending });
    }

    // Endpoint privado para que APP-CREPES sincronice citas canceladas por ticket
    if (action === 'cancelled') {
      if (!isAuthorized(req)) return json({ error: 'No autorizado' }, 401);
      const cancelled = netlifyBookings
        .filter((b) => b.status === 'cancelada')
        .map((b) => ({ id: b.id, codigo: b.codigo || null }));
      return json({ cancelled });
    }

    // Endpoint público para ver disponibilidad del calendario
    const fecha = url.searchParams.get('fecha');
    const month = url.searchParams.get('month');

    let slots = mergePublicSlots(localSlots, netlifyBookings);
    if (fecha) {
      slots = slots.filter((s) => s.fecha === fecha);
    } else if (month) {
      slots = slots.filter((s) => s.fecha.startsWith(month));
    }

    const publicSlots = slots.map((s) => ({
      id: s.id,
      codigo: s.codigo || null,
      fecha: s.fecha,
      hora_inicio: s.hora_inicio,
      hora_fin: s.hora_fin,
      bloqueado_hasta: formatMinutes(toMinutes(s.hora_fin) + BUFFER_MINUTES),
      titulo: s.titulo,
      solicitante_nombre: s.solicitante_nombre,
      source: s.source,
    }));

    return json({ reservas: publicSlots, bufferMinutes: BUFFER_MINUTES });
  }

  if (req.method === 'POST') {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'JSON inválido' }, 400);
    }

    // Cancelación pública usando el código de ticket (SALA-XXXX)
    if (body.action === 'self_cancel') {
      const targetCode = typeof body.codigo === 'string' ? body.codigo.trim().toUpperCase() : '';
      const motivo = typeof body.motivo === 'string' && body.motivo.trim() ? body.motivo.trim() : 'Cancelada por el solicitante con su ticket';
      if (!targetCode) {
        return json({ error: 'Código de reserva requerido.' }, 400);
      }

      const { netlifyBookings, localSlots } = await getStoreData(store);
      let cancelledBooking: BookingSlot | null = null;
      let alreadyCancelled = false;

      const updatedBookings = netlifyBookings.map((b) => {
        if ((b.codigo || '').toUpperCase() === targetCode) {
          if (b.status === 'cancelada') {
            alreadyCancelled = true;
            return b;
          }
          cancelledBooking = {
            ...b,
            status: 'cancelada',
            cancelReason: motivo,
            cancelledAt: new Date().toISOString(),
          };
          return cancelledBooking;
        }
        return b;
      });

      if (alreadyCancelled) {
        return json({ error: `La reserva ${targetCode} ya se encontraba cancelada.` }, 400);
      }
      if (!cancelledBooking) {
        return json({ error: `No se encontró una reserva activa con el código "${targetCode}".` }, 404);
      }

      await store.setJSON('netlify-bookings', updatedBookings);

      const filteredLocal = localSlots.filter((ls) => (ls.codigo || '').toUpperCase() !== targetCode);
      if (filteredLocal.length !== localSlots.length) {
        await store.setJSON('local-slots', filteredLocal);
      }

      const emailResult = await sendCancellationEmail(cancelledBooking, motivo, true);
      return json({
        ok: true,
        codigo: targetCode,
        emailSent: emailResult.sent,
        emailWarning: emailResult.error || null,
      });
    }

    // Acciones privadas de sincronización / cancelación desde APP-CREPES
    if (body.action === 'sync_calendar' || body.action === 'mark_synced' || body.action === 'cancel_reserva' || body.action === 'clear_all') {
      if (!isAuthorized(req)) return json({ error: 'No autorizado' }, 401);
      const { netlifyBookings, localSlots } = await getStoreData(store);

      if (body.action === 'clear_all') {
        await store.setJSON('netlify-bookings', []);
        await store.setJSON('local-slots', []);
        return json({ ok: true, cleared: true });
      }

      if (body.action === 'mark_synced') {
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        const updated = netlifyBookings.map((b) => (ids.includes(b.id) ? { ...b, synced: true } : b));
        await store.setJSON('netlify-bookings', updated);
        return json({ ok: true, marked: ids.length });
      }

      if (body.action === 'sync_calendar') {
        const slots = Array.isArray(body.slots) ? (body.slots as BookingSlot[]) : [];
        await store.setJSON('local-slots', slots);
        return json({ ok: true, count: slots.length });
      }

      if (body.action === 'cancel_reserva') {
        const targetId = typeof body.id === 'string' ? body.id.trim() : '';
        const targetCode = typeof body.codigo === 'string' ? body.codigo.trim().toUpperCase() : '';
        const motivo = typeof body.motivo === 'string' && body.motivo.trim() ? body.motivo.trim() : 'Cancelada por el administrador';

        let cancelledBooking: BookingSlot | null = null;
        const updatedBookings = netlifyBookings.map((b) => {
          const match = (targetId && b.id === targetId) || (targetCode && (b.codigo || '').toUpperCase() === targetCode);
          if (match) {
            cancelledBooking = {
              ...b,
              status: 'cancelada',
              cancelReason: motivo,
              cancelledAt: new Date().toISOString(),
            };
            return cancelledBooking;
          }
          return b;
        });

        await store.setJSON('netlify-bookings', updatedBookings);

        // También quitar de localSlots si existía allí
        const filteredLocal = localSlots.filter(
          (ls) => !((targetId && ls.id === targetId) || (targetCode && (ls.codigo || '').toUpperCase() === targetCode))
        );
        if (filteredLocal.length !== localSlots.length) {
          await store.setJSON('local-slots', filteredLocal);
        }

        let emailResult: { sent: boolean; error?: string } = { sent: false };
        if (cancelledBooking) {
          emailResult = await sendCancellationEmail(cancelledBooking, motivo);
        }

        return json({ ok: true, found: Boolean(cancelledBooking), emailSent: emailResult.sent, emailWarning: emailResult.error || null });
      }
    }

    // Creación pública de reserva de Sala de Juntas
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const titulo = typeof body.titulo === 'string' ? body.titulo.trim() : '';
    const descripcion = typeof body.descripcion === 'string' ? body.descripcion.trim() : '';
    const fecha = typeof body.fecha === 'string' ? body.fecha.trim() : '';
    const hora_inicio = typeof body.hora_inicio === 'string' ? body.hora_inicio.trim() : '';
    const hora_fin = typeof body.hora_fin === 'string' ? body.hora_fin.trim() : '';

    if (!nombre || !email || !titulo || !fecha || !hora_inicio || !hora_fin) {
      return json({ error: 'Todos los campos obligatorios deben estar completos.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: 'El correo electrónico no es válido.' }, 400);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return json({ error: 'Formato de fecha inválido (YYYY-MM-DD).' }, 400);
    }
    if (hora_inicio < '06:00' || hora_fin > '22:00' || hora_inicio >= hora_fin) {
      return json({ error: 'El horario debe estar entre 06:00 y 22:00, y la hora fin debe ser mayor a la hora inicio.' }, 400);
    }

    const { localSlots, netlifyBookings } = await getStoreData(store);
    const sameDaySlots = mergePublicSlots(localSlots, netlifyBookings).filter((s) => s.fecha === fecha);

    const conflict = sameDaySlots.find((s) => hasConflictWithBuffer(hora_inicio, hora_fin, s.hora_inicio, s.hora_fin));
    if (conflict) {
      const blockedUntil = formatMinutes(toMinutes(conflict.hora_fin) + BUFFER_MINUTES);
      return json(
        {
          error: `Conflicto de horario: ya existe la reserva "${conflict.titulo}" de ${conflict.hora_inicio} a ${conflict.hora_fin}. Con el margen de 1 hora queda bloqueada hasta las ${blockedUntil}.`,
        },
        409
      );
    }

    const codigo = generateBookingCode(netlifyBookings);
    const newBooking: BookingSlot = {
      id: `res-${crypto.randomUUID()}`,
      codigo,
      status: 'confirmada',
      fecha,
      hora_inicio,
      hora_fin,
      titulo,
      solicitante_nombre: nombre,
      solicitante_email: email,
      descripcion,
      source: 'netlify',
      synced: false,
      createdAt: new Date().toISOString(),
    };

    const cutoff = new Date(Date.now() - 60 * 86400 * 1000).toISOString().slice(0, 10);
    const updatedList = [...netlifyBookings.filter((b) => b.fecha >= cutoff), newBooking];
    await store.setJSON('netlify-bookings', updatedList);

    const emailResult = await sendConfirmationEmail(newBooking);

    return json({
      ok: true,
      reserva: {
        id: newBooking.id,
        codigo: newBooking.codigo,
        fecha: newBooking.fecha,
        hora_inicio: newBooking.hora_inicio,
        hora_fin: newBooking.hora_fin,
        bloqueado_hasta: formatMinutes(toMinutes(newBooking.hora_fin) + BUFFER_MINUTES),
        titulo: newBooking.titulo,
        solicitante_nombre: newBooking.solicitante_nombre,
      },
      emailSent: emailResult.sent,
      emailWarning: emailResult.error || null,
    });
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config: Config = {
  path: '/api/reservas',
};
