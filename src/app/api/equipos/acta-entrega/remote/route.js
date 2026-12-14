import { NextResponse } from 'next/server';
import crypto from 'crypto';

function getRelayConfig() {
  const portalUrl = (process.env.REMOTE_SIGN_PORTAL_URL || '').trim().replace(/\/+$/, '');
  const secret = (process.env.REMOTE_SIGN_SECRET || '').trim();
  return { portalUrl, secret };
}

// ============================================
// POST — Generate remote signing link & push acta to Netlify relay
// ============================================
export async function POST(request) {
  try {
    const { getUserFromRequest, hasPermission } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { logAudit } = require('@/lib/audit');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    if (!hasPermission(user, 'actas_entrega', db)) {
      return NextResponse.json({ error: 'No tienes permisos para gestionar Actas de Entrega' }, { status: 403 });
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
        actaId: acta.id,
        fecha: acta.fecha,
        quien_recibe: acta.quien_recibe,
        cedula_recibe: acta.cedula_recibe,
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

    logAudit({
      user,
      accion: 'Actualizar',
      modulo: 'Equipos',
      descripcion: `Generó enlace de firma remota para Acta #${actaId} (Receptor: ${acta.quien_recibe})`,
      registro_afectado: `ACTA-${actaId}`,
      request,
    });

    return NextResponse.json({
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
    const syncAll = searchParams.get('syncAll') === '1';

    let pendingActas = [];
    if (idParam) {
      const acta = db.prepare('SELECT id, quien_recibe, remote_token, remote_status, firma_recibe FROM actas_entrega WHERE id = ?').get(parseInt(idParam));
      if (!acta) return NextResponse.json({ error: 'Acta no encontrada' }, { status: 404 });
      if (acta.remote_token && acta.remote_status === 'pendiente') {
        pendingActas = [acta];
      } else {
        return NextResponse.json({
          status: acta.remote_status || (acta.firma_recibe ? 'firmada' : 'none'),
          synced: false,
          hasFirmaRecibe: Boolean(acta.firma_recibe),
        });
      }
    } else if (syncAll) {
      pendingActas = db.prepare(`
        SELECT id, quien_recibe, remote_token, remote_status, firma_recibe
        FROM actas_entrega
        WHERE remote_status = 'pendiente' AND remote_token IS NOT NULL AND estado = 'pendiente'
      `).all();
    } else {
      return NextResponse.json({ error: 'Debe especificar id o syncAll=1' }, { status: 400 });
    }

    let syncedCount = 0;
    let lastStatus = 'pendiente';
    let lastFirma = null;

    for (const acta of pendingActas) {
      const relayRes = await fetch(`${portalUrl}/api/relay?token=${encodeURIComponent(acta.remote_token)}`, {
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

      if (data.status === 'signed' && data.firmaRecibe) {
        db.prepare(`
          UPDATE actas_entrega
          SET firma_recibe = ?,
              remote_status = 'firmada',
              updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(data.firmaRecibe, acta.id);

        syncedCount++;
        lastFirma = data.firmaRecibe;

        // Best-effort cleanup in Netlify Blobs
        fetch(`${portalUrl}/api/relay?token=${encodeURIComponent(acta.remote_token)}`, {
          method: 'DELETE',
          headers: { 'x-relay-secret': secret },
        }).catch(() => {});

        logAudit({
          user,
          accion: 'Actualizar',
          modulo: 'Equipos',
          descripcion: `Sincronizó firma remota recibida para Acta #${acta.id} (${acta.quien_recibe})`,
          registro_afectado: `ACTA-${acta.id}`,
          request,
        });
      } else if (data.status === 'expired') {
        db.prepare(`
          UPDATE actas_entrega
          SET remote_status = 'expirada',
              updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(acta.id);
      }
    }

    return NextResponse.json({
      syncedCount,
      synced: syncedCount > 0,
      status: syncedCount > 0 ? 'firmada' : lastStatus,
      firmaRecibe: lastFirma,
    });
  } catch (error) {
    console.error('Acta Entrega Remote GET error:', error);
    return NextResponse.json({ error: 'Error al sincronizar firmas remotas' }, { status: 500 });
  }
}
