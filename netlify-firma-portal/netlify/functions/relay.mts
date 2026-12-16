
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const STORE_NAME = 'remote-signatures';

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

export default async (req: Request, _context: Context) => {
  if (!isAuthorized(req)) {
    return json({ error: 'No autorizado' }, 401);
  }

  const store = getStore(STORE_NAME);
  const url = new URL(req.url);

  if (req.method === 'POST') {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'JSON inválido' }, 400);
    }

    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || token.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
      return json({ error: 'Token inválido' }, 400);
    }

    const role = body.role === 'entrega' ? 'entrega' : 'recibe';
    const record = {
      token,
      role,
      actaId: body.actaId ?? null,
      fecha: body.fecha || '',
      quien_recibe: body.quien_recibe || '',
      cedula_recibe: body.cedula_recibe || '',
      nombre_entrega: body.nombre_entrega || '',
      cedula_entrega: body.cedula_entrega || '',
      cargo: body.cargo || '',
      area: body.area || '',
      ciudad: body.ciudad || '',
      tipo_ubicacion: body.tipo_ubicacion || 'pdv',
      equipos_lista: Array.isArray(body.equipos_lista) ? body.equipos_lista : [],
      observaciones: body.observaciones || '',
      expiresAt: body.expiresAt || new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
      status: 'pending',
      firmaRecibe: null,
      firmaEntrega: null,
      nombreEntrega: body.nombre_entrega || '',
      cedulaEntrega: body.cedula_entrega || '',
      signedAt: null,
    };

    await store.setJSON(token, record);
    return json({ ok: true, token, expiresAt: record.expiresAt });
  }

  const token = (url.searchParams.get('token') || '').trim();
  if (!token) {
    return json({ error: 'Token requerido' }, 400);
  }

  if (req.method === 'GET') {
    const entry = await store.get(token, { type: 'json' }) as Record<string, unknown> | null;
    if (!entry) {
      return json({ error: 'Registro no encontrado', status: 'not_found' }, 404);
    }

    const isExpired = entry.expiresAt && new Date(String(entry.expiresAt)).getTime() < Date.now();
    return json({
      role: entry.role || 'recibe',
      status: entry.status === 'signed' ? 'signed' : isExpired ? 'expired' : 'pending',
      firmaRecibe: entry.firmaRecibe || null,
      firmaEntrega: entry.firmaEntrega || null,
      nombreEntrega: entry.nombreEntrega || '',
      cedulaEntrega: entry.cedulaEntrega || '',
      signedAt: entry.signedAt || null,
      expiresAt: entry.expiresAt || null,
    });
  }

  if (req.method === 'DELETE') {
    await store.delete(token);
    return json({ ok: true, deleted: true });
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config: Config = {
  path: '/api/relay',
};
