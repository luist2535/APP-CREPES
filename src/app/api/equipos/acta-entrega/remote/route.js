import { NextResponse } from 'next/server';
import crypto from 'crypto';

function getRelayConfig() {
  const portalUrl = (process.env.REMOTE_SIGN_PORTAL_URL || '').trim().replace(/\/+$/, '');
  const secret = (process.env.REMOTE_SIGN_SECRET || '').trim();
  return { portalUrl, secret };
}

// ============================================
// POST — Generate remote signing link & push acta to Netlify relay
// Supports role: 'recibe' (default) | 'entrega'
// ============================================
export async function POST(request) {
  try {
    const { getUserFromRequest, hasPermission, hasActionPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db) || !hasActionPermission(user, 'actas_entrega', 'firmar_remoto', db)) {
      return NextResponse.json({ error: 'Tu cargo no tiene permisos para generar enlaces de firma remota' }, { status: 403 });
    }

    const { portalUrl, secret } = getRelayConfig();
    if (!portalUrl || !secret) {
      return NextResponse.json(
        { error: 'Falta configurar REMOTE_SIGN_PORTAL_URL y REMOTE_SIGN_SECRET en el archivo .env del servidor.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const actaId = parseInt(body?.id);
    const role = body?.role === 'entrega' ? 'entrega' : 'recibe';
    const nombreEntrega = typeof body?.nombreEntrega === 'string' ? body.nombreEntrega.trim() : '';
    const cedulaEntrega = typeof body?.cedulaEntrega === 'string' ? body.cedulaEntrega.trim() : '';

    if (!actaId) {
      return NextResponse.json({ error: 'ID del acta requerido' }, { status: 400 });
    }

    const acta = db.prepare('SELECT * FROM actas_entrega WHERE id = ?').get(actaId);
    if (!acta) {
      return NextResponse.json({ error: 'Acta no encontrada' }, { status: 404 });
    }
    if (acta.estado === 'firmada') {
      return NextResponse.json({ error: 'Esta acta ya está completamente firmada.' }, { status: 400 });
    }

    let equiposLista = [];
    try {
      equiposLista = JSON.parse(acta.equipos || '[]');
    } catch {
      equiposLista = [];
    }

    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

    const relayRes = await fetch(`${portalUrl}/api/relay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-relay-secret': secret,
      },
      body: JSON.stringify({
        token,
        role,
        actaId: acta.id,
        fecha: acta.fecha,
        quien_recibe: acta.quien_recibe,
        cedula_recibe: acta.cedula_recibe,
        nombre_entrega: nombreEntrega || acta.nombre_entrega || '',
        cedula_entrega: cedulaEntrega || acta.cedula_entrega || '',
        cargo: acta.cargo || '',
        area: acta.area || '',
        ciudad: acta.ciudad || '',
        tipo_ubicacion: acta.tipo_ubicacion || 'pdv',
        equipos_lista: equiposLista,
        observaciones: acta.observaciones || '',
        expiresAt,
      }),
    });

    if (!relayRes.ok) {
      const errText = await relayRes.text().catch(() => '');
      return NextResponse.json(
        { error: `No se pudo publicar en el portal de firmas (${relayRes.status}): ${errText || 'Error de conexión'}` },
        { status: 502 }
      );
    }

    const remoteUrl = `${portalUrl}/firmar/${token}`;

    if (role === 'entrega') {
      db.prepare(`
        UPDATE actas_entrega
        SET remote_entrega_token = ?,
            remote_entrega_url = ?,
            remote_entrega_status = 'pendiente',
            remote_entrega_sent_at = datetime('now', 'localtime'),
            remote_entrega_expires_at = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(token, remoteUrl, expiresAt, actaId);
    } else {
      db.prepare(`
        UPDATE actas_entrega
        SET remote_token = ?,
            remote_url = ?,
            remote_status = 'pendiente',
            remote_sent_at = datetime('now', 'localtime'),
            remote_expires_at = ?,
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(token, remoteUrl, expiresAt, actaId);
    }

    logAudit({
      user,
      accion: 'Actualizar',
      modulo: 'Actas de Entrega',
      descripcion: `Generó enlace de firma remota (${role === 'entrega' ? 'Quien Entrega' : 'Quien Recibe'}) para Acta #${actaId}`,
      registro_afectado: `ACTA-${actaId}`,
      request,
    });

    return NextResponse.json({
      role,
      remoteUrl,
      token,
      expiresAt,
      message: 'Enlace de firma remota generado exitosamente',
    });
  } catch (error) {
    console.error('Acta Entrega Remote POST error:', error);
    return NextResponse.json({ error: 'Error interno al generar enlace remoto' }, { status: 500 });
  }
}

// ============================================
// GET — Sync remote signature(s) from Netlify relay
// ============================================
export async function GET(request) {
  try {
    const { getUserFromRequest, hasPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db)) {
      return NextResponse.json({ error: 'No tienes permisos para acceder a Actas de Entrega' }, { status: 403 });
    }

    const { portalUrl, secret } = getRelayConfig();
    if (!portalUrl || !secret) {
      return NextResponse.json(
        { error: 'Falta configurar REMOTE_SIGN_PORTAL_URL y REMOTE_SIGN_SECRET en .env' },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    const roleFilter = searchParams.get('role'); // optional 'recibe' | 'entrega'
    const syncAll = searchParams.get('syncAll') === '1';

    const jobs = [];
    if (idParam) {
      const acta = db.prepare(`
        SELECT id, quien_recibe, remote_token, remote_status, firma_recibe,
               remote_entrega_token, remote_entrega_status, firma_entrega, nombre_entrega, cedula_entrega
        FROM actas_entrega WHERE id = ?
      `).get(parseInt(idParam));
      if (!acta) return NextResponse.json({ error: 'Acta no encontrada' }, { status: 404 });

      if ((!roleFilter || roleFilter === 'recibe') && acta.remote_token && acta.remote_status === 'pendiente') {
        jobs.push({ acta, role: 'recibe', token: acta.remote_token });
      }
      if ((!roleFilter || roleFilter === 'entrega') && acta.remote_entrega_token && acta.remote_entrega_status === 'pendiente') {
        jobs.push({ acta, role: 'entrega', token: acta.remote_entrega_token });
      }
    } else if (syncAll) {
      const pendingActas = db.prepare(`
        SELECT id, quien_recibe, remote_token, remote_status, firma_recibe,
               remote_entrega_token, remote_entrega_status, firma_entrega, nombre_entrega, cedula_entrega
        FROM actas_entrega
        WHERE estado = 'pendiente'
          AND ((remote_status = 'pendiente' AND remote_token IS NOT NULL)
            OR (remote_entrega_status = 'pendiente' AND remote_entrega_token IS NOT NULL))
      `).all();

      for (const acta of pendingActas) {
        if (acta.remote_status === 'pendiente' && acta.remote_token) {
          jobs.push({ acta, role: 'recibe', token: acta.remote_token });
        }
        if (acta.remote_entrega_status === 'pendiente' && acta.remote_entrega_token) {
          jobs.push({ acta, role: 'entrega', token: acta.remote_entrega_token });
        }
      }
    } else {
      return NextResponse.json({ error: 'Debe especificar id o syncAll=1' }, { status: 400 });
    }

    let syncedCount = 0;
    let syncedRecibe = null;
    let syncedEntrega = null;
    let lastStatus = 'pendiente';

    for (const job of jobs) {
      const relayRes = await fetch(`${portalUrl}/api/relay?token=${encodeURIComponent(job.token)}`, {
        headers: { 'x-relay-secret': secret },
        cache: 'no-store',
      });

      if (relayRes.status === 401) {
        return NextResponse.json(
          { error: 'REMOTE_SIGN_SECRET en .env no coincide con el configurado en Netlify.' },
          { status: 502 }
        );
      }
      if (relayRes.status === 404) {
        lastStatus = 'not_found';
        continue;
      }
      if (!relayRes.ok) {
        continue;
      }

      const data = await relayRes.json();
      lastStatus = data.status;

      if (data.status === 'signed') {
        if (job.role === 'entrega' && data.firmaEntrega) {
          db.prepare(`
            UPDATE actas_entrega
            SET firma_entrega = ?,
                nombre_entrega = COALESCE(NULLIF(?, ''), nombre_entrega),
                cedula_entrega = COALESCE(NULLIF(?, ''), cedula_entrega),
                remote_entrega_status = 'firmada',
                updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `).run(data.firmaEntrega, data.nombreEntrega || '', data.cedulaEntrega || '', job.acta.id);

          syncedCount++;
          syncedEntrega = {
            firmaEntrega: data.firmaEntrega,
            nombreEntrega: data.nombreEntrega || '',
            cedulaEntrega: data.cedulaEntrega || '',
          };
        } else if (job.role === 'recibe' && data.firmaRecibe) {
          db.prepare(`
            UPDATE actas_entrega
            SET firma_recibe = ?,
                remote_status = 'firmada',
                updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `).run(data.firmaRecibe, job.acta.id);

          syncedCount++;
          syncedRecibe = data.firmaRecibe;
        }

        fetch(`${portalUrl}/api/relay?token=${encodeURIComponent(job.token)}`, {
          method: 'DELETE',
          headers: { 'x-relay-secret': secret },
        }).catch(() => {});

        logAudit({
          user,
          accion: 'Actualizar',
          modulo: 'Actas de Entrega',
          descripcion: `Sincronizó firma remota (${job.role === 'entrega' ? 'Quien Entrega' : 'Quien Recibe'}) para Acta #${job.acta.id}`,
          registro_afectado: `ACTA-${job.acta.id}`,
          request,
        });
      } else if (data.status === 'expired') {
        if (job.role === 'entrega') {
          db.prepare(`UPDATE actas_entrega SET remote_entrega_status = 'expirada', updated_at = datetime('now', 'localtime') WHERE id = ?`).run(job.acta.id);
        } else {
          db.prepare(`UPDATE actas_entrega SET remote_status = 'expirada', updated_at = datetime('now', 'localtime') WHERE id = ?`).run(job.acta.id);
        }
      }
    }

    return NextResponse.json({
      syncedCount,
      synced: syncedCount > 0,
      status: syncedCount > 0 ? 'firmada' : lastStatus,
      firmaRecibe: syncedRecibe,
      entregaData: syncedEntrega,
    });
  } catch (error) {
    console.error('Acta Entrega Remote GET error:', error);
    return NextResponse.json({ error: 'Error al sincronizar firmas remotas' }, { status: 500 });
  }
}
