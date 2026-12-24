import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { getDb } from '@/lib/db';
import { getUserFromRequest, hasPermission, hasActionPermission } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const user = getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const db = getDb();
    const canBackup = hasPermission(user, 'admin', db) || hasActionPermission(user, 'auditoria', 'backup_bd', db);
    if (!canBackup) {
      return NextResponse.json(
        { error: 'No autorizado. Tu cargo no tiene permiso para descargar respaldos de Base de Datos.' },
        { status: 403 }
      );
    }
    const backupsDir = path.join(/*turbopackIgnore: true*/ process.cwd(), 'database', 'backups');
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const fileName = `crepes_backup_${stamp}.sqlite`;
    const targetPath = path.join(backupsDir, fileName);

    // Respaldo atómico en caliente usando SQLite Online Backup API (seguro con modo WAL activo)
    await db.backup(targetPath);

    const fileBuffer = fs.readFileSync(targetPath);

    // Retener únicamente las últimas 10 copias locales en database/backups para cuidar espacio en disco
    try {
      const files = fs
        .readdirSync(backupsDir)
        .filter(f => f.endsWith('.sqlite'))
        .map(f => ({ name: f, full: path.join(backupsDir, f), mtime: fs.statSync(path.join(backupsDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);

      for (const old of files.slice(10)) {
        try { fs.unlinkSync(old.full); } catch {}
      }
    } catch {}

    logAudit({
      user,
      accion: 'Exportar',
      modulo: 'Sistemas',
      severidad: 'advertencia',
      descripcion: `Generó y descargó respaldo en caliente de Base de Datos SQLite (${(fileBuffer.length / (1024 * 1024)).toFixed(2)} MB)`,
      registro_afectado: 'DB-BACKUP',
      datos_despues: { archivo: fileName, tamano_kb: Math.round(fileBuffer.length / 1024) },
      request
    });

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(fileBuffer.length),
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    console.error('SQLite backup error:', error);
    return NextResponse.json({ error: 'Error al generar el respaldo de la base de datos' }, { status: 500 });
  }
}
