import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    const bcrypt = require('bcryptjs');
    
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const db = getDb();
    const { hasPermission } = require('@/lib/auth');
    if (!hasPermission(user, 'admin', db)) {
      return NextResponse.json({ error: 'No autorizado. Se requieren permisos de Administración' }, { status: 403 });
    }
    const { entity, data } = await request.json();
    
    if (!entity || !data) {
      return NextResponse.json({ error: 'Entidad y datos son requeridos' }, { status: 400 });
    }

    if (entity === 'user') {
      const { nombre, email, password, rol_id, ciudad_id, pdv_id, firma } = data;
      if (!nombre || !email || !rol_id) {
        return NextResponse.json({ error: 'Campos obligatorios faltantes para el usuario' }, { status: 400 });
      }
      // Si el admin proporciona una contraseña, validar su complejidad
      if (password) {
        const { validatePassword } = require('@/lib/security');
        const pwValidation = validatePassword(password);
        if (!pwValidation.valid) {
          return NextResponse.json({ error: pwValidation.message }, { status: 400 });
        }
      }
      
      // Generar contraseña temporal segura si no se proporciona una
      const crypto = require('crypto');
      const tempPassword = crypto.randomBytes(4).toString('hex'); // 8 caracteres aleatorios
      const finalPassword = password || ('Temp.' + tempPassword);
      const debeCambiar = password ? 0 : 1;
      
      // Check if email already exists
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        return NextResponse.json({ error: 'El correo electrónico ya está registrado' }, { status: 409 });
      }

      const passwordHash = bcrypt.hashSync(finalPassword, 10);
      const result = db.prepare(`
        INSERT INTO users (nombre, email, password_hash, rol_id, ciudad_id, pdv_id, debe_cambiar_password, firma)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(nombre, email, passwordHash, parseInt(rol_id), ciudad_id ? parseInt(ciudad_id) : null, pdv_id ? parseInt(pdv_id) : null, debeCambiar, firma || null);
      
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Usuarios',
        descripcion: `Creó un nuevo usuario: ${nombre} (${email})`,
        registro_afectado: 'USR-' + result.lastInsertRowid,
        datos_despues: { id: result.lastInsertRowid, nombre, email, rol_id: parseInt(rol_id), ciudad_id: ciudad_id || null, pdv_id: pdv_id || null },
        request
      });
      return NextResponse.json({ 
        id: result.lastInsertRowid, 
        message: 'Usuario creado exitosamente',
        ...(debeCambiar ? { contraseña_temporal: finalPassword, nota: 'El usuario deberá cambiarla al iniciar sesión.' } : {})
      });
    }

    if (entity === 'pdv') {
      const { nombre, ciudad_id, direccion, hora_apertura, hora_cierre } = data;
      if (!nombre || !ciudad_id) {
        return NextResponse.json({ error: 'Nombre y ciudad son requeridos para el PDV' }, { status: 400 });
      }
      
      const result = db.prepare(`
        INSERT INTO pdv (nombre, ciudad_id, direccion, hora_apertura, hora_cierre, estado_id)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(nombre, parseInt(ciudad_id), direccion || '', hora_apertura || '08:00', hora_cierre || '22:00');
      
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Administración',
        descripcion: `Creó nuevo Punto de Venta: ${nombre}`,
        registro_afectado: 'PDV-' + result.lastInsertRowid,
        datos_despues: { id: result.lastInsertRowid, nombre, ciudad_id: parseInt(ciudad_id), direccion, hora_apertura, hora_cierre },
        request
      });
      return NextResponse.json({ id: result.lastInsertRowid, message: 'Punto de Venta creado exitosamente' });
    }

    if (entity === 'ciudad') {
      const { nombre } = data;
      if (!nombre) {
        return NextResponse.json({ error: 'El nombre de la ciudad es requerido' }, { status: 400 });
      }

      const existing = db.prepare('SELECT id FROM ciudades WHERE nombre = ?').get(nombre);
      if (existing) {
        return NextResponse.json({ error: 'La ciudad ya existe' }, { status: 409 });
      }

      const result = db.prepare('INSERT INTO ciudades (nombre) VALUES (?)').run(nombre);
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Administración',
        descripcion: `Registró nueva ciudad: ${nombre}`,
        registro_afectado: 'CIU-' + result.lastInsertRowid,
        datos_despues: { id: result.lastInsertRowid, nombre },
        request
      });
      return NextResponse.json({ id: result.lastInsertRowid, message: 'Ciudad creada exitosamente' });
    }

    if (entity === 'area') {
      const { nombre, descripcion, color } = data;
      if (!nombre) {
        return NextResponse.json({ error: 'El nombre del área es requerido' }, { status: 400 });
      }

      const result = db.prepare('INSERT INTO areas (nombre, descripcion, color) VALUES (?, ?, ?)')
        .run(nombre, descripcion || '', color || '#8B6914');
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Administración',
        descripcion: `Creó nueva área funcional: ${nombre}`,
        registro_afectado: 'AREA-' + result.lastInsertRowid,
        datos_despues: { id: result.lastInsertRowid, nombre, descripcion },
        request
      });
      return NextResponse.json({ id: result.lastInsertRowid, message: 'Área creada exitosamente' });
    }

    if (entity === 'tipo_visita') {
      const { area_id, nombre } = data;
      if (!area_id || !nombre) {
        return NextResponse.json({ error: 'Área y nombre de tipo de visita son requeridos' }, { status: 400 });
      }

      const result = db.prepare('INSERT INTO tipos_visita (area_id, nombre) VALUES (?, ?)')
        .run(parseInt(area_id), nombre);
      const { logAudit } = require('@/lib/audit');
      logAudit({
        user,
        accion: 'Crear',
        modulo: 'Administración',
        descripcion: `Creó tipo de visita "${nombre}" (Área #${area_id})`,
        registro_afectado: 'TV-' + result.lastInsertRowid,
        datos_despues: { id: result.lastInsertRowid, area_id: parseInt(area_id), nombre },
        request
      });
      return NextResponse.json({ id: result.lastInsertRowid, message: 'Tipo de visita creado exitosamente' });
    }

    return NextResponse.json({ error: 'Entidad no reconocida' }, { status: 400 });
  } catch (error) {
    console.error('Admin POST error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const db = getDb();
    const { hasPermission } = require('@/lib/auth');
    if (!hasPermission(user, 'admin', db)) {
      return NextResponse.json({ error: 'No autorizado. Se requieren permisos de Administración' }, { status: 403 });
    }
    const { entity, id, data } = await request.json();
    
    if (!entity || !id || !data) {
      return NextResponse.json({ error: 'Entidad, ID y datos son requeridos' }, { status: 400 });
    }

    if (entity === 'user') {
      const prevUser = db.prepare('SELECT id, nombre, email, rol_id, ciudad_id, pdv_id, activo, firma FROM users WHERE id = ?').get(id);
      if ('activo' in data) {
        db.prepare('UPDATE users SET activo = ? WHERE id = ?').run(data.activo ? 1 : 0, id);
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Usuarios',
          severidad: data.activo ? 'info' : 'advertencia',
          descripcion: `Cambió el estado del usuario ${prevUser?.nombre || '#' + id}`,
          registro_afectado: 'USR-' + id,
          datos_antes: prevUser ? { activo: Boolean(prevUser.activo) } : null,
          datos_despues: { activo: Boolean(data.activo) },
          request
        });
        return NextResponse.json({ message: 'Estado del usuario actualizado' });
      } else {
        const { nombre, email, rol_id, ciudad_id, pdv_id, password, firma } = data;
        if (!nombre || !email || !rol_id) {
          return NextResponse.json({ error: 'Nombre, email y rol son requeridos' }, { status: 400 });
        }

        // Verificar si el email ya existe para otro usuario
        const existing = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, id);
        if (existing) {
          return NextResponse.json({ error: 'El correo electrónico ya está registrado por otro usuario' }, { status: 409 });
        }

        if (password) {
          const { validatePassword } = require('@/lib/security');
          const pwValidation = validatePassword(password);
          if (!pwValidation.valid) {
            return NextResponse.json({ error: pwValidation.message }, { status: 400 });
          }
          const bcrypt = require('bcryptjs');
          const passwordHash = bcrypt.hashSync(password, 10);
          db.prepare(`
            UPDATE users 
            SET nombre = ?, email = ?, rol_id = ?, ciudad_id = ?, pdv_id = ?, password_hash = ?
            WHERE id = ?
          `).run(nombre, email, parseInt(rol_id), ciudad_id ? parseInt(ciudad_id) : null, pdv_id ? parseInt(pdv_id) : null, passwordHash, id);
        } else {
          db.prepare(`
            UPDATE users 
            SET nombre = ?, email = ?, rol_id = ?, ciudad_id = ?, pdv_id = ?
            WHERE id = ?
          `).run(nombre, email, parseInt(rol_id), ciudad_id ? parseInt(ciudad_id) : null, pdv_id ? parseInt(pdv_id) : null, id);
        }

        if (firma !== undefined) {
          db.prepare('UPDATE users SET firma = ? WHERE id = ?').run(firma || null, id);
        }

        const antesUser = prevUser ? {
          nombre: prevUser.nombre,
          email: prevUser.email,
          rol_id: prevUser.rol_id,
          ciudad_id: prevUser.ciudad_id || null,
          pdv_id: prevUser.pdv_id || null,
          ...(password ? { password_cambiado: false } : {}),
          ...(firma !== undefined ? { firma: prevUser.firma ? 'Registrada' : 'Sin firma' } : {})
        } : null;

        const despuesUser = {
          nombre,
          email,
          rol_id: parseInt(rol_id),
          ciudad_id: ciudad_id ? parseInt(ciudad_id) : null,
          pdv_id: pdv_id ? parseInt(pdv_id) : null,
          ...(password ? { password_cambiado: true } : {}),
          ...(firma !== undefined ? { firma: firma ? 'Registrada' : 'Sin firma' } : {})
        };

        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Usuarios',
          severidad: (prevUser && Number(prevUser.rol_id) !== Number(rol_id)) || password ? 'advertencia' : 'info',
          descripcion: `Editó al usuario ${prevUser?.nombre || nombre}`,
          registro_afectado: 'USR-' + id,
          datos_antes: antesUser,
          datos_despues: despuesUser,
          request
        });
        return NextResponse.json({ message: 'Usuario actualizado exitosamente' });
      }
    }

    if (entity === 'pdv') {
      const prevPdv = db.prepare('SELECT id, nombre, ciudad_id, direccion, hora_apertura, hora_cierre, activo FROM pdv WHERE id = ?').get(id);
      if ('activo' in data) {
        db.prepare('UPDATE pdv SET activo = ? WHERE id = ?').run(data.activo ? 1 : 0, id);
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Administración',
          severidad: data.activo ? 'info' : 'advertencia',
          descripcion: `Cambió estado del PDV ${prevPdv?.nombre || '#' + id}`,
          registro_afectado: 'PDV-' + id,
          datos_antes: prevPdv ? { activo: Boolean(prevPdv.activo) } : null,
          datos_despues: { activo: Boolean(data.activo) },
          request
        });
        return NextResponse.json({ message: 'Estado del PDV actualizado' });
      } else {
        const { nombre, ciudad_id, direccion, hora_apertura, hora_cierre } = data;
        if (!nombre || !ciudad_id) {
          return NextResponse.json({ error: 'Nombre y ciudad son requeridos' }, { status: 400 });
        }

        db.prepare(`
          UPDATE pdv 
          SET nombre = ?, ciudad_id = ?, direccion = ?, hora_apertura = ?, hora_cierre = ?
          WHERE id = ?
        `).run(nombre, parseInt(ciudad_id), direccion || '', hora_apertura || '08:00', hora_cierre || '22:00', id);

        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Administración',
          descripcion: `Editó el Punto de Venta ${prevPdv?.nombre || nombre}`,
          registro_afectado: 'PDV-' + id,
          datos_antes: prevPdv ? {
            nombre: prevPdv.nombre,
            ciudad_id: prevPdv.ciudad_id,
            direccion: prevPdv.direccion || '',
            hora_apertura: prevPdv.hora_apertura || '08:00',
            hora_cierre: prevPdv.hora_cierre || '22:00'
          } : null,
          datos_despues: {
            nombre,
            ciudad_id: parseInt(ciudad_id),
            direccion: direccion || '',
            hora_apertura: hora_apertura || '08:00',
            hora_cierre: hora_cierre || '22:00'
          },
          request
        });

        return NextResponse.json({ message: 'Punto de Venta actualizado exitosamente' });
      }
    }

    if (entity === 'ciudad') {
      if ('activa' in data) {
        const prevCiudad = db.prepare('SELECT id, nombre, activa FROM ciudades WHERE id = ?').get(id);
        db.prepare('UPDATE ciudades SET activa = ? WHERE id = ?').run(data.activa ? 1 : 0, id);
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Administración',
          severidad: data.activa ? 'info' : 'advertencia',
          descripcion: `Cambió estado de la ciudad ${prevCiudad?.nombre || '#' + id}`,
          registro_afectado: 'CIU-' + id,
          datos_antes: prevCiudad ? { activo: Boolean(prevCiudad.activa) } : null,
          datos_despues: { activo: Boolean(data.activa) },
          request
        });
        return NextResponse.json({ message: 'Estado de la ciudad actualizado' });
      }
    }

    if (entity === 'area') {
      if ('activa' in data) {
        const prevArea = db.prepare('SELECT id, nombre, activa FROM areas WHERE id = ?').get(id);
        db.prepare('UPDATE areas SET activa = ? WHERE id = ?').run(data.activa ? 1 : 0, id);
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Editar',
          modulo: 'Administración',
          severidad: data.activa ? 'info' : 'advertencia',
          descripcion: `Cambió estado del área ${prevArea?.nombre || '#' + id}`,
          registro_afectado: 'AREA-' + id,
          datos_antes: prevArea ? { activo: Boolean(prevArea.activa) } : null,
          datos_despues: { activo: Boolean(data.activa) },
          request
        });
        return NextResponse.json({ message: 'Estado del área actualizado' });
      }
    }

    return NextResponse.json({ error: 'Entidad o acción no reconocida' }, { status: 400 });
  } catch (error) {
    console.error('Admin PUT error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { getUserFromRequest } = require('@/lib/auth');
    const { getDb } = require('@/lib/db');
    
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const db = getDb();
    const { hasPermission } = require('@/lib/auth');
    if (!hasPermission(user, 'admin', db)) {
      return NextResponse.json({ error: 'No autorizado. Se requieren permisos de Administración' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const entity = searchParams.get('entity');
    const id = searchParams.get('id');
    
    if (!entity || !id) {
      return NextResponse.json({ error: 'Entidad e ID son requeridos' }, { status: 400 });
    }
    
    const force = searchParams.get('force') === 'true';

    if (entity === 'user') {
      if (parseInt(id) === 1) {
        return NextResponse.json({ error: 'No se puede eliminar al administrador principal' }, { status: 400 });
      }
      
      try {
        const { logAudit } = require('@/lib/audit');
        const prevUser = db.prepare('SELECT id, nombre, email, rol_id FROM users WHERE id = ?').get(id);
        if (force) {
          db.prepare("UPDATE users SET deleted = 1, activo = 0, email = email || '_deleted_' || id WHERE id = ?").run(id);
          logAudit({
            user,
            accion: 'Eliminar',
            modulo: 'Usuarios',
            descripcion: `Forzó baja lógica del usuario ${prevUser?.nombre || '#' + id} (${prevUser?.email || ''})`,
            registro_afectado: 'USR-' + id,
            datos_antes: prevUser || { id },
            datos_despues: { activo: 0, deleted: 1 },
            request
          });
          return NextResponse.json({ message: 'Usuario eliminado (simuladamente) exitosamente' });
        } else {
          db.prepare('DELETE FROM users WHERE id = ?').run(id);
          logAudit({
            user,
            accion: 'Eliminar',
            modulo: 'Usuarios',
            descripcion: `Eliminó físicamente al usuario ${prevUser?.nombre || '#' + id} (${prevUser?.email || ''})`,
            registro_afectado: 'USR-' + id,
            datos_antes: prevUser || { id },
            request
          });
          return NextResponse.json({ message: 'Usuario eliminado exitosamente' });
        }
      } catch (err) {
        if (err.message.includes('FOREIGN KEY')) {
          return NextResponse.json({ 
            error: 'No se puede eliminar el usuario porque tiene historial asociado (visitas, solicitudes, etc.).',
            needsForceDelete: true
          }, { status: 409 });
        }
        throw err;
      }
    }

    if (entity === 'pdv') {
      try {
        const prevPdv = db.prepare('SELECT id, nombre, ciudad_id, direccion FROM pdv WHERE id = ?').get(id);
        db.prepare('DELETE FROM pdv WHERE id = ?').run(id);
        const { logAudit } = require('@/lib/audit');
        logAudit({
          user,
          accion: 'Eliminar',
          modulo: 'Administración',
          descripcion: `Eliminó el Punto de Venta ${prevPdv?.nombre || '#' + id}`,
          registro_afectado: 'PDV-' + id,
          datos_antes: prevPdv || { id },
          request
        });
        return NextResponse.json({ message: 'Punto de Venta eliminado exitosamente' });
      } catch (err) {
        if (err.message.includes('FOREIGN KEY')) {
          return NextResponse.json({ 
            error: 'No se puede eliminar el Punto de Venta porque tiene visitas, solicitudes o equipos asociados. Por favor desactívalo en su lugar.' 
          }, { status: 409 });
        }
        throw err;
      }
    }
    
    return NextResponse.json({ error: 'Entidad no reconocida' }, { status: 400 });
  } catch (error) {
    console.error('Admin DELETE error:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
