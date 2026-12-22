import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const { syncNetlifyReservas } = require('@/lib/calendarioSync');

    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const result = await syncNetlifyReservas(db, user.id);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error en sync-netlify:', error);
    return NextResponse.json({ ok: false, imported: 0, error: error.message }, { status: 500 });
  }
}
