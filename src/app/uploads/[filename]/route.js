import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import { getUserFromRequest } from '@/lib/auth';

const PUBLIC_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.ico']);

const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar'
};

export async function GET(request, { params }) {
  try {
    const resolvedParams = await params;
    const rawFilename = resolvedParams?.filename;

    if (!rawFilename || typeof rawFilename !== 'string') {
      return new NextResponse('Filename missing', { status: 400 });
    }

    // Sanitizar estrictamente contra Path Traversal (../, \, rutas absolutas o bytes nulos)
    const decoded = decodeURIComponent(rawFilename).replace(/\0/g, '');
    const safeFilename = path.basename(decoded);
    if (!safeFilename || safeFilename !== decoded || safeFilename.startsWith('.')) {
      return new NextResponse('Invalid filename', { status: 400 });
    }

    const ext = path.extname(safeFilename).toLowerCase();

    // Documentos internos (PDF, Excel, Word, ZIP, CSV) exigen sesión autenticada activa
    if (!PUBLIC_IMAGE_EXTENSIONS.has(ext)) {
      const user = getUserFromRequest(request);
      if (!user) {
        return new NextResponse('No autorizado', { status: 401 });
      }
    }

    // Directorios acotados estáticamente dentro de public/uploads y public/archivos
    // Usamos turbopackIgnore para evitar que el empaquetador escanee todo el árbol de trabajo
    const uploadsBase = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public', 'uploads');
    const archivosBase = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public', 'archivos');

    const candidatePaths = [
      path.join(uploadsBase, safeFilename),
      path.join(archivosBase, 'general', safeFilename),
      path.join(archivosBase, 'pdf', safeFilename),
      path.join(archivosBase, 'documentos', safeFilename),
      path.join(archivosBase, 'excel', safeFilename),
      path.join(archivosBase, 'fotos', safeFilename),
    ];

    let fileBuffer = null;

    for (const candidate of candidatePaths) {
      try {
        fileBuffer = await fs.readFile(/*turbopackIgnore: true*/ candidate);
        break;
      } catch {
        // Seguir buscando en subcarpetas permitidas
      }
    }

    if (!fileBuffer) {
      return new NextResponse('File not found', { status: 404 });
    }

    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const { searchParams } = new URL(request.url);
    const isDownload =
      searchParams.get('download') === '1' ||
      searchParams.get('dl') === '1' ||
      searchParams.get('descargar') === '1';

    const forceAttachment =
      isDownload ||
      [
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/zip',
        'application/vnd.rar'
      ].includes(contentType);

    const dispositionType = forceAttachment ? 'attachment' : 'inline';
    const encodedFilename = encodeURIComponent(safeFilename);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${dispositionType}; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': PUBLIC_IMAGE_EXTENSIONS.has(ext)
          ? 'private, max-age=86400'
          : 'private, no-cache'
      }
    });
  } catch (error) {
    console.error('Serve uploads route error:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
