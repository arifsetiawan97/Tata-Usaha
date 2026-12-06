import nodemailer from 'nodemailer';

function readMailEnv() {
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFrom = (process.env.RESEND_FROM || '').trim();

  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const rawSmtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpHost =
    rawSmtpHost || (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
  const smtpPort = parseInt((process.env.SMTP_PORT || '465').trim(), 10) || 465;
  const rawSecure = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const smtpSecure = rawSecure ? rawSecure === 'true' || rawSecure === '1' : smtpPort === 465;
  const smtpFrom = (process.env.SMTP_FROM || smtpUser || '').trim();

  return {
    resendApiKey,
    resendFrom,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom
  };
}

export function getMailProviderStatus() {
  const env = readMailEnv();
  if (env.resendApiKey) {
    return { configured: true, provider: 'resend' };
  }
  if (env.smtpHost && env.smtpUser && env.smtpPass) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'none' };
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendAdminResetCodeEmail({
  toEmail,
  code,
  expiresMinutes = 15,
  currentUsername = 'admin'
}) {
  const env = readMailEnv();
  const status = getMailProviderStatus();
  if (!status.configured) {
    return {
      ok: false,
      providerMissing: true,
      error:
        'Layanan pengiriman email server belum dikonfigurasi (tambahkan SMTP_USER/SMTP_PASS atau RESEND_API_KEY).'
    };
  }

  const subject = 'Kode Verifikasi Reset Username & Sandi Admin';
  const safeUser = escapeHtml(currentUsername);
  const safeCode = escapeHtml(code);
  const textBody = [
    'Halo Administrator,',
    '',
    'Kami menerima permintaan reset username dan kata sandi Admin.',
    `Username Admin saat ini: @${currentUsername}`,
    `Kode Verifikasi Anda: ${code}`,
    `Berlaku selama: ${expiresMinutes} menit (hanya dapat digunakan satu kali).`,
    '',
    'Jika Anda tidak meminta reset ini, abaikan email ini dan segera periksa keamanan akun Anda.'
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;">
      <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a;">Reset Akses Konsol Database Admin</h2>
      <p style="margin: 0 0 12px; font-size: 14px; line-height: 1.5; color: #334155;">
        Permintaan pemulihan username dan kata sandi Admin telah diajukan untuk akun <strong>@${safeUser}</strong>.
      </p>
      <div style="margin: 20px 0; padding: 16px; background: #0f172a; color: #fbbf24; border-radius: 10px; text-align: center;">
        <div style="font-size: 12px; color: #94a3b8; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 1px;">Kode Verifikasi 6 Digit</div>
        <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; font-family: monospace;">${safeCode}</div>
      </div>
      <p style="margin: 0 0 10px; font-size: 13px; color: #475569;">
        Kode ini berlaku selama <strong>${expiresMinutes} menit</strong> dan hanya berlaku satu kali pemakaian.
      </p>
      <p style="margin: 0; font-size: 12px; color: #64748b;">
        Jika Anda tidak merasa mengajukan permintaan ini, abaikan email ini.
      </p>
    </div>
  `.trim();

  if (status.provider === 'resend') {
    const fromHeader = env.resendFrom || 'Admin System <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [toEmail],
        subject,
        text: textBody,
        html: htmlBody
      })
    });
    if (!res.ok) {
      return { ok: false, error: 'Gagal mengirim email melalui penyedia email server.' };
    }
    return { ok: true, provider: 'resend' };
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass
    }
  });

  await transporter.sendMail({
    from: env.smtpFrom || env.smtpUser,
    to: toEmail,
    subject,
    text: textBody,
    html: htmlBody
  });

  return { ok: true, provider: 'smtp' };
}
