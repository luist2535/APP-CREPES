import nodemailer from 'nodemailer';
import type { Config, Context } from '@netlify/functions';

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
  if (req.method !== 'POST') {
    return json({ error: 'Método no permitido' }, 405);
  }

  if (!isAuthorized(req)) {
    return json({ error: 'No autorizado' }, 401);
  }

  let body: {
    to?: string;
    subject?: string;
    html?: string;
    smtp?: { host?: string; port?: number; user?: string; pass?: string };
  };

  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  const to = (body.to || '').trim();
  const subject = (body.subject || '').trim();
  const html = body.html || '';

  if (!to || !subject || !html) {
    return json({ error: 'Faltan campos requeridos: to, subject, html' }, 400);
  }

  const host = (Netlify.env.get('SMTP_HOST') || body.smtp?.host || 'smtp.gmail.com').trim();
  const port = parseInt(Netlify.env.get('SMTP_PORT') || String(body.smtp?.port || 587), 10);
  const user = (Netlify.env.get('SMTP_USER') || body.smtp?.user || '').trim();
  const pass = (Netlify.env.get('SMTP_PASS') || body.smtp?.pass || '').trim();

  if (!user || !pass) {
    return json({ error: 'Credenciales SMTP no configuradas en Netlify ni en la petición.' }, 400);
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });

    const plainText = html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const info = await transporter.sendMail({
      from: `"Crepes en Punto" <${user}>`,
      replyTo: user,
      to,
      subject,
      text: plainText,
      html,
    });

    return json({ ok: true, messageId: info.messageId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error enviando correo';
    return json({ ok: false, error: message }, 502);
  }
};

export const config: Config = {
  path: '/api/send-email',
};
