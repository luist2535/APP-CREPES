import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest } from '@/lib/auth';

export async function PATCH(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const db = getDb();
    const { recibir_correos } = await request.json();

    db.prepare('UPDATE users SET recibir_correos = ? WHERE id = ?').run(recibir_correos ? 1 : 0, user.id);

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Usuarios',
      descripcion: `${recibir_correos ? 'Activó' : 'Desactivó'} la recepción de notificaciones por correo`,
      registro_afectado: `USR-${user.id}`,
      datos_despues: { recibir_correos: Boolean(recibir_correos) },
      request
    });

    return NextResponse.json({ message: 'Preferencia de notificaciones actualizada.' });
  } catch (error) {
    console.error('PATCH /api/users/notificaciones error:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
