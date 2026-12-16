import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const STORE_NAME = 'remote-signatures';
const MAX_SIGNATURE_LENGTH = 600_000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default async (req: Request, _context: Context) => {
  const store = getStore(STORE_NAME);
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const token = (url.searchParams.get('token') || '').trim();
    if (!token) return json({ error: 'Enlace inválido' }, 400);

    const entry = await store.get(token, { type: 'json' }) as Record<string, unknown> | null;
    if (!entry) {
      return json({ error: 'Este enlace no existe o ya fue procesado.' }, 404);
    }

    const isExpired = entry.expiresAt && new Date(String(entry.expiresAt)).getTime() < Date.now();
    if (isExpired && entry.status !== 'signed') {
      return json({ error: 'Este enlace de firma ha expirado.', status: 'expired' }, 410);
    }

    return json({
      role: entry.role || 'recibe',
      status: entry.status || 'pending',
      signedAt: entry.signedAt || null,
      acta: {
        fecha: entry.fecha,
        quien_recibe: entry.quien_recibe,
        cedula_recibe: entry.cedula_recibe,
        nombre_entrega: entry.nombre_entrega || '',
        cedula_entrega: entry.cedula_entrega || '',
        cargo: entry.cargo,
        area: entry.area,
        ciudad: entry.ciudad,
        tipo_ubicacion: entry.tipo_ubicacion,
        equipos_lista: entry.equipos_lista || [],
        observaciones: entry.observaciones || '',
        expiresAt: entry.expiresAt,
      },
    });
  }

  if (req.method === 'POST') {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Solicitud inválida' }, 400);
    }

    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token) return json({ error: 'Token requerido' }, 400);

    const entry = await store.get(token, { type: 'json' }) as Record<string, unknown> | null;
    if (!entry) {
      return json({ error: 'Este enlace no existe o ya fue cerrado.' }, 404);
    }
    if (entry.status === 'signed') {
      return json({ error: 'Esta acta ya fue firmada anteriormente.' }, 409);
    }

    const isExpired = entry.expiresAt && new Date(String(entry.expiresAt)).getTime() < Date.now();
    if (isExpired) {
      return json({ error: 'Este enlace de firma ha expirado.' }, 410);
    }

    const role = entry.role === 'entrega' ? 'entrega' : 'recibe';
    const signedAt = new Date().toISOString();

    if (role === 'entrega') {
      const nombreEntrega = typeof body.nombreEntrega === 'string' ? body.nombreEntrega.trim() : '';
      const cedulaEntrega = typeof body.cedulaEntrega === 'string' ? body.cedulaEntrega.trim() : '';
      const firmaEntrega = typeof body.firmaEntrega === 'string' ? body.firmaEntrega.trim() : '';

      if (!nombreEntrega || !cedulaEntrega) {
        return json({ error: 'Nombre y cédula de quien entrega son obligatorios.' }, 400);
      }
      if (!firmaEntrega.startsWith('data:image/png;base64,')) {
        return json({ error: 'La firma debe ser una imagen PNG válida.' }, 400);
      }
      if (firmaEntrega.length > MAX_SIGNATURE_LENGTH) {
        return json({ error: 'La imagen de la firma es demasiado grande.' }, 400);
      }

      await store.setJSON(token, {
        ...entry,
        status: 'signed',
        nombreEntrega,
        cedulaEntrega,
        firmaEntrega,
        signedAt,
      });
    } else {
      const firmaRecibe = typeof body.firmaRecibe === 'string' ? body.firmaRecibe.trim() : '';
      if (!firmaRecibe.startsWith('data:image/png;base64,')) {
        return json({ error: 'La firma debe ser una imagen PNG válida.' }, 400);
      }
      if (firmaRecibe.length > MAX_SIGNATURE_LENGTH) {
        return json({ error: 'La imagen de la firma es demasiado grande.' }, 400);
      }

      await store.setJSON(token, {
        ...entry,
        status: 'signed',
        firmaRecibe,
        signedAt,
      });
    }

    return json({ ok: true, status: 'signed', signedAt });
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config: Config = {
  path: '/api/public-acta',
};
