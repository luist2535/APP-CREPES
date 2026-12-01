import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb } from '@/lib/db';
import { getUserFromRequest, comparePassword } from '@/lib/auth';
import { validatePassword } from '@/lib/security';
import { logAudit } from '@/lib/audit';

export async function POST(request) {
  try {
    const sessionUser = getUserFromRequest(request);
    if (!sessionUser) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { currentPassword, newPassword } = await request.json();
    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Debes ingresar tu contraseña actual y la nueva contraseña.' }, { status: 400 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json({ error: 'La nueva contraseña debe ser diferente a la actual.' }, { status: 400 });
    }

    const pwValidation = validatePassword(newPassword);
    if (!pwValidation.valid) {
      return NextResponse.json({ error: pwValidation.message }, { status: 400 });
    }

    const db = getDb();
    const dbUser = db.prepare('SELECT id, nombre, email, rol_id, password_hash FROM users WHERE id = ? AND activo = 1').get(sessionUser.id);
    if (!dbUser) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    if (!comparePassword(currentPassword, dbUser.password_hash)) {
      logAudit({
        user: sessionUser,
        accion: 'Login Fallido',
        modulo: 'Autenticación',
        severidad: 'advertencia',
        descripcion: 'Intento fallido de cambio de contraseña (clave actual incorrecta)',
        registro_afectado: `USR-${dbUser.id}`,
        request
      });
      return NextResponse.json({ error: 'La contraseña actual ingresada no es correcta.' }, { status: 401 });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ?, debe_cambiar_password = 0 WHERE id = ?').run(newHash, dbUser.id);

    logAudit({
      user: sessionUser,
      accion: 'Editar',
      modulo: 'Autenticación',
      severidad: 'advertencia',
      descripcion: 'Actualizó voluntariamente su contraseña desde su perfil',
      registro_afectado: `USR-${dbUser.id}`,
      request
    });

    return NextResponse.json({ success: true, message: '¡Tu contraseña ha sido actualizada exitosamente!' });
  } catch (error) {
    console.error('Change password error:', error);
    return NextResponse.json({ error: 'Error interno al cambiar la contraseña' }, { status: 500 });
  }
}
