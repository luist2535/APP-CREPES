import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission } from '@/lib/auth';
import { encrypt, decrypt } from '@/lib/security';

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const db = getDb();
    if (!hasPermission(user, 'admin', db)) {
      return NextResponse.json({ error: 'No autorizado. Se requieren permisos de Configuración del Sistema' }, { status: 403 });
    }
    const configRows = db.prepare("SELECT * FROM configuraciones").all();
    
    const settings = {
      smtp_host: 'smtp.gmail.com',
      smtp_port: '587',
      smtp_user: '',
      smtp_pass: ''
    };

    configRows.forEach((row) => {
      if (row.clave in settings) {
        if (row.clave === 'smtp_pass') {
          settings[row.clave] = decrypt(row.valor);
        } else {
          settings[row.clave] = row.valor;
        }
      }
    });

    return NextResponse.json({ settings });
  } catch (error) {
    console.error('Error en GET api/admin/email-settings:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const db = getDb();
    if (!hasPermission(user, 'admin', db)) {
      return NextResponse.json({ error: 'No autorizado. Se requieren permisos de Configuración del Sistema' }, { status: 403 });
    }
    const body = await request.json();
    const { smtp_host, smtp_port, smtp_user, smtp_pass } = body;

    if (!smtp_host || !smtp_port || !smtp_user) {
      return NextResponse.json({ error: 'Host, Puerto y Correo remitente son requeridos.' }, { status: 400 });
    }

    const prevConfigs = Object.fromEntries(
      db.prepare("SELECT clave, valor FROM configuraciones WHERE clave IN ('smtp_host','smtp_port','smtp_user')").all().map(r => [r.clave, r.valor])
    );

    // Upsert values in the database
    const stmt = db.prepare("INSERT OR REPLACE INTO configuraciones (clave, valor) VALUES (?, ?)");
    stmt.run('smtp_host', smtp_host);
    stmt.run('smtp_port', String(smtp_port));
    stmt.run('smtp_user', smtp_user);
    if (smtp_pass !== undefined && smtp_pass !== null) {
      stmt.run('smtp_pass', encrypt(smtp_pass));
    }

    const { logAudit } = require('@/lib/audit');
    logAudit({
      user,
      accion: 'Editar',
      modulo: 'Administración',
      severidad: 'advertencia',
      descripcion: `Actualizó la configuración del servidor de correo SMTP (${smtp_host}:${smtp_port})`,
      registro_afectado: 'CFG-SMTP',
      datos_antes: prevConfigs,
      datos_despues: { smtp_host, smtp_port: String(smtp_port), smtp_user, password_actualizado: Boolean(smtp_pass) },
      request
    });

    return NextResponse.json({ success: true, message: 'Configuración de correo actualizada correctamente.' });
  } catch (error) {
    console.error('Error en POST api/admin/email-settings:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
