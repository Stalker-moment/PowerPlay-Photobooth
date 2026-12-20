import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer, { Transporter } from 'nodemailer';
import {
  MAIL_MODE,
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASSWORD,
  MAIL_FROM,
} from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOGO_CID = 'powerplay-logo';
const EMAIL_LOGO_PATH = path.resolve(__dirname, '../../assets/powerplay-logo-email.png');

let transporter: Transporter | null = null;
let cachedLogoBuffer: Buffer | null | undefined = undefined;

function getInlineLogoAttachment() {
  if (cachedLogoBuffer === undefined) {
    try {
      cachedLogoBuffer = fs.existsSync(EMAIL_LOGO_PATH) ? fs.readFileSync(EMAIL_LOGO_PATH) : null;
    } catch {
      cachedLogoBuffer = null;
    }
  }
  if (!cachedLogoBuffer) return [];
  return [
    {
      filename: 'powerplay-logo.png',
      content: cachedLogoBuffer,
      contentType: 'image/png',
      cid: LOGO_CID,
      contentDisposition: 'inline' as const,
    },
  ];
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSender(displayName?: string): string {
  const angleMatch = MAIL_FROM.match(/<([^>]+)>/);
  const emailAddr = (angleMatch ? angleMatch[1] : MAIL_FROM).trim();
  if (!displayName) return MAIL_FROM;
  return `${displayName} <${emailAddr}>`;
}

export function smtpTransport(): Transporter {
  if (transporter) return transporter;

  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });

  return transporter;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  fromName?: string;
  text?: string;
  html?: string;
  attachments?: Array<{
    filename: string;
    content?: any;
    path?: string;
    contentType?: string;
    cid?: string;
    contentDisposition?: 'inline' | 'attachment';
  }>;
}

export async function sendEmail(options: SendMailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (MAIL_MODE === 'disabled') {
    console.log('[Mailer] Mail is disabled. Skipping message to:', options.to);
    return { success: true };
  }

  if (MAIL_MODE === 'log') {
    console.log('[Mailer Log Preview]', {
      from: formatSender(options.fromName),
      to: options.to,
      subject: options.subject,
      text: options.text,
    });
    return { success: true, messageId: 'log-simulated-id' };
  }

  try {
    const transport = smtpTransport();
    const info = await transport.sendMail({
      from: formatSender(options.fromName),
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      attachments: options.attachments,
    });

    return { success: true, messageId: info.messageId };
  } catch (err: any) {
    console.error('[Mailer Error]', err.message);
    return { success: false, error: err.message };
  }
}

interface EmailLayoutOptions {
  pageTitle: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  subtitle?: string;
  bodyHtml: string;
  footerLine1?: string;
  footerLine2?: string;
  hasLogo: boolean;
}

/**
 * Shared PowerPlay 3.0 dark-mode-proof HTML email shell.
 * Uses 100% inline styles + table layout so Gmail Android/iOS Dark Mode, Apple Mail,
 * and Outlook keep crisp high contrast on both header and body.
 */
function renderPowerplayEmailLayout(opts: EmailLayoutOptions): string {
  const logoHtml = opts.hasLogo
    ? `<img src="cid:${LOGO_CID}" alt="PowerPlay 3.0" width="136" style="display:block; margin:0 auto 14px auto; width:136px; max-width:100%; height:auto; border:0; outline:none;" />`
    : `<div style="display:inline-block; margin-bottom:12px; padding:6px 14px; border-radius:999px; background-color:#360C20; border:1px solid #F7C65B; color:#FFE8A3; font-size:13px; font-weight:800; letter-spacing:0.08em;">POWERPLAY 3.0</div>`;

  const subtitleHtml = opts.subtitle
    ? `<p style="margin:8px 0 0 0; font-size:13.5px; line-height:1.45; color:#F4DCE6;">${opts.subtitle}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="id" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(opts.pageTitle)}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body, table, td, p, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    img { -ms-interpolation-mode: bicubic; }
    @media only screen and (max-width: 600px) {
      .pp-outer { padding: 14px 8px !important; }
      .pp-body { padding: 22px 18px !important; }
      .pp-header { padding: 24px 18px 22px 18px !important; }
      .pp-title { font-size: 20px !important; }
      .pp-cta-btn { display: block !important; width: 100% !important; box-sizing: border-box !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F4EFE4; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#1E293B;">
  <div style="display:none; font-size:1px; color:#F4EFE4; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">
    ${escapeHtml(opts.preheader)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; background-color:#F4EFE4;">
    <tr>
      <td align="center" class="pp-outer" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px; width:100%; margin:0 auto; background-color:#FFFFFF; border:1px solid #DFD3BC; border-radius:16px; overflow:hidden;">
          <!-- Festival 3-Color Ribbon -->
          <tr>
            <td style="padding:0; line-height:0; font-size:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                <tr>
                  <td width="34%" height="4" style="height:4px; background-color:#F7C65B; font-size:0; line-height:0;">&nbsp;</td>
                  <td width="33%" height="4" style="height:4px; background-color:#D86A92; font-size:0; line-height:0;">&nbsp;</td>
                  <td width="33%" height="4" style="height:4px; background-color:#3BA396; font-size:0; line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Dark-Mode-Proof Deep Berry Header -->
          <tr>
            <td align="center" class="pp-header" style="background-color:#581736; padding:28px 24px 24px 24px; text-align:center; border-bottom:2px solid #F7C65B;">
              ${logoHtml}
              <div style="display:inline-block; padding:4px 12px; border-radius:999px; background-color:#380D22; border:1px solid #F7C65B; color:#FFE8A3; font-size:11px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase; margin-bottom:10px;">
                ${escapeHtml(opts.eyebrow)}
              </div>
              <h1 class="pp-title" style="margin:0; font-size:22px; font-weight:800; line-height:1.3; color:#FFFFFF;">
                ${escapeHtml(opts.heading)}
              </h1>
              ${subtitleHtml}
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td class="pp-body" style="padding:26px 24px; background-color:#FFFFFF; color:#1E293B; font-size:15px; line-height:1.62;">
              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Clean Footer -->
          <tr>
            <td align="center" style="padding:18px 20px; background-color:#FAF6EE; border-top:1px solid #E8DFCE; text-align:center; font-size:12px; line-height:1.55; color:#64748B;">
              <strong style="color:#475569;">${escapeHtml(opts.footerLine1 || 'PowerPlay 3.0 · Teknik Elektro UNS 2026')}</strong><br />
              ${escapeHtml(opts.footerLine2 || 'Satu Irama · Satu Suara · Satu Warna')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderSummaryRows(rows: Array<{ label: string; value: string; valueColor?: string }>): string {
  const trs = rows
    .map((row, idx) => {
      const border = idx < rows.length - 1 ? 'border-bottom:1px dashed #DFD4BF;' : '';
      const color = row.valueColor || '#1E293B';
      return `<tr>
        <td style="padding:8px 0; ${border} font-size:13.5px; color:#52606D; vertical-align:top;">${escapeHtml(row.label)}</td>
        <td align="right" style="padding:8px 0 8px 12px; ${border} font-size:13.5px; font-weight:700; color:${color}; text-align:right; vertical-align:top; word-break:break-word;">${row.value}</td>
      </tr>`;
    })
    .join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; margin:18px 0; background-color:#FAF6EE; border:1px solid #E5DAC6; border-radius:12px;">
    <tr>
      <td style="padding:8px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse;">
          ${trs}
        </table>
      </td>
    </tr>
  </table>`;
}

function renderPrimaryButton(label: string, href: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 12px 0;">
    <tr>
      <td align="center">
        <a href="${escapeHtml(href)}" target="_blank" class="pp-cta-btn" style="display:inline-block; background-color:#84254F; color:#FFFFFF; font-size:15px; font-weight:800; text-decoration:none; padding:14px 28px; border-radius:10px; text-align:center; mso-padding-alt:0;">
          ${label}
        </a>
      </td>
    </tr>
  </table>`;
}

function renderFallbackLink(label: string, href: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px; background-color:#FAF6EE; border:1px solid #E8DFCE; border-radius:10px;">
    <tr>
      <td style="padding:12px 14px; font-size:12px; line-height:1.5; color:#52606D;">
        <div style="margin-bottom:4px; font-weight:600;">${escapeHtml(label)}</div>
        <a href="${escapeHtml(href)}" target="_blank" style="color:#84254F; text-decoration:underline; word-break:break-all;">${escapeHtml(href)}</a>
      </td>
    </tr>
  </table>`;
}

/** Sends guest their claimed photobooth digital photos & video link */
export async function sendPhotoboothMemoriesEmail(params: {
  to: string;
  eventTitle?: string;
  claimUrl: string;
  sessionId: string;
  photoCount?: number;
}): Promise<{ success: boolean; error?: string }> {
  const { to, eventTitle = 'PowerPlay 3.0 Photobooth', claimUrl, sessionId, photoCount = 4 } = params;
  const cleanTitle = eventTitle.replace(/^CAM\.\s*/i, '').trim() || 'PowerPlay 3.0 Photobooth';
  const attachments = getInlineLogoAttachment();

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo,</p>
    <p style="margin:0 0 14px 0;">
      Terima kasih sudah mengabadikan momen seru di bilik foto <strong>${escapeHtml(cleanTitle)}</strong>! Seluruh hasil foto kamu sudah selesai diproses dan siap diunduh dalam kualitas penuh.
    </p>
    ${renderSummaryRows([
      { label: 'Acara', value: escapeHtml(cleanTitle) },
      { label: 'Paket Unduhan', value: `${photoCount} Foto Asli + Cetakan 300 DPI + Live Photo` },
      { label: 'ID Sesi', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12.5px;">${escapeHtml(sessionId)}</span>` },
    ])}
    ${renderPrimaryButton('Lihat &amp; Unduh Foto Saya &rarr;', claimUrl)}
    ${renderFallbackLink('Jika tombol di atas tidak terbuka, salin tautan berikut ke browser ponsel kamu:', claimUrl)}
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: `Foto Photobooth Kamu Siap — ${cleanTitle}`,
    preheader: `Seluruh ${photoCount} foto, cetakan 300 DPI, dan live photo dari ${cleanTitle} sudah siap diunduh.`,
    eyebrow: 'PHOTOBOOTH · POWERPLAY 3.0',
    heading: 'Kenangan Photobooth Kamu Sudah Siap!',
    subtitle: 'Simpan foto resolusi tinggi & live photo langsung ke ponselmu.',
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 Photobooth · Teknik Elektro UNS 2026',
    footerLine2: 'Satu Irama · Satu Suara · Satu Warna',
    hasLogo: attachments.length > 0,
  });

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 Photobooth',
    subject: `Foto Photobooth Kamu Sudah Siap! — ${cleanTitle}`,
    text: `Halo! Kenangan foto photobooth kamu di ${cleanTitle} (${photoCount} foto + strip 300 DPI + live photo) sudah siap diunduh. Buka tautan berikut: ${claimUrl} | ID Sesi: ${sessionId}`,
    html,
    attachments,
  });
}

/** Sends Photobooth Payment Receipt */
export async function sendPaymentReceiptEmail(params: {
  to: string;
  orderId: string;
  amount: number;
  paidAt: Date;
  sessionId?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { to, orderId, amount, paidAt, sessionId } = params;
  const formattedAmount = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(paidAt);

  const attachments = getInlineLogoAttachment();
  const shortSession = (sessionId || orderId).slice(0, 22);

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo,</p>
    <p style="margin:0 0 14px 0;">
      Pembayaran sesi photobooth kamu di <strong>PowerPlay 3.0</strong> telah berhasil diverifikasi. Berikut rincian bukti transaksi resmi kamu:
    </p>
    ${renderSummaryRows([
      { label: 'Nomor Pesanan', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12.5px;">${escapeHtml(orderId)}</span>` },
      { label: 'Metode Pembayaran', value: 'QRIS' },
      { label: 'Waktu Transaksi', value: escapeHtml(formattedDate) },
      { label: 'ID Sesi', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12.5px;">${escapeHtml(shortSession)}</span>` },
      { label: 'Status', value: 'LUNAS · BERHASIL', valueColor: '#15803D' },
      { label: 'Total Bayar', value: `<span style="font-size:16px;">${escapeHtml(formattedAmount)}</span>`, valueColor: '#84254F' },
    ])}
    <p style="margin:14px 0 0 0; font-size:13px; color:#52606D;">
      Simpan email ini sebagai bukti sah pembayaran sesi foto kamu di stand PowerPlay 3.0 Photobooth.
    </p>
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: `Bukti Pembayaran Photobooth — ${orderId}`,
    preheader: `Pembayaran photobooth sebesar ${formattedAmount} telah berhasil diverifikasi (${orderId}).`,
    eyebrow: 'BUKTI PEMBAYARAN · LUNAS',
    heading: 'Pembayaran Photobooth Berhasil!',
    subtitle: `Total ${formattedAmount} telah diterima.`,
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 Photobooth · Teknik Elektro UNS 2026',
    footerLine2: 'Satu Irama · Satu Suara · Satu Warna',
    hasLogo: attachments.length > 0,
  });

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 Photobooth',
    subject: `Bukti Pembayaran Photobooth: ${formattedAmount} — ${orderId}`,
    text: `Pembayaran sesi foto PowerPlay 3.0 Photobooth (${orderId}) sebesar ${formattedAmount} telah berhasil diverifikasi pada ${formattedDate}.`,
    html,
    attachments,
  });
}

/** Sends PowerPlay 3.0 Unified Account + SSO credentials when a participant submits lanyard registration */
export async function sendPowerplayLanyardAccountEmail(params: {
  to: string;
  name: string;
  division: string;
  nim: string;
  loginUrl: string;
  photoboothLoginUrl: string;
  initialPassword: string | null;
  accountMode: 'created' | 'linked';
}): Promise<{ success: boolean; error?: string }> {
  const { to, name, division, nim, loginUrl, photoboothLoginUrl, initialPassword, accountMode } = params;
  const safeName = escapeHtml(name);
  const safeDivision = escapeHtml(division);
  const safeNim = escapeHtml(nim.toUpperCase());
  const safeEmail = escapeHtml(to);
  const attachments = getInlineLogoAttachment();

  const credentialRows = [
    { label: 'Nama', value: safeName },
    { label: 'Divisi / NIM', value: `${safeDivision} · <span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;">${safeNim}</span>` },
    { label: 'Email Login (SSO)', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;">${safeEmail}</span>` },
    ...(accountMode === 'created' && initialPassword
      ? [
          {
            label: 'Kata Sandi Awal',
            value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:15px; letter-spacing:0.06em;">${escapeHtml(initialPassword)}</span>`,
            valueColor: '#84254F',
          },
        ]
      : [
          {
            label: 'Status Akun SSO',
            value: 'Tertaut ke akun PowerPlay/Photobooth kamu yang sudah ada (pakai sandi lama)',
            valueColor: '#15803D',
          },
        ]),
  ];

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      Pendataan lanyard <strong>PowerPlay 3.0</strong> kamu sudah kami terima dan sedang menunggu verifikasi bukti pembayaran dari panitia.
      Sekaligus, akun terpadu <strong>PowerPlay SSO</strong> kamu kini sudah aktif dan terkoneksi langsung antara <strong>Web Utama PowerPlay</strong> dan <strong>Web Photobooth &amp; Galeri AI</strong>!
    </p>
    ${renderSummaryRows(credentialRows)}
    ${renderPrimaryButton('Masuk ke Akun PowerPlay Saya &rarr;', loginUrl)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">
      <tr>
        <td align="center">
          <a href="${escapeHtml(photoboothLoginUrl)}" target="_blank" style="display:inline-block; padding:10px 20px; border-radius:9px; border:1.5px solid #233958; color:#233958; font-size:13.5px; font-weight:700; text-decoration:none;">
            Masuk ke Photobooth &amp; Galeri AI &#8599;
          </a>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px; background-color:#FAF6EE; border-left:4px solid #84254F; border-radius:6px;">
      <tr>
        <td style="padding:12px 14px; font-size:12.5px; line-height:1.55; color:#475569;">
          <strong style="color:#1E293B;">Keuntungan Akun SSO:</strong> Satu akun ini dapat digunakan untuk mengecek status lanyard, mengubah lagu tema &amp; media sosial kartu profil, melihat foto galeri AI secara otomatis, serta mengambil hasil <strong>Photobooth</strong> tanpa perlu mengisi data diri ulang.${
            accountMode === 'created' && initialPassword
              ? ' Demi keamanan, segera ganti kata sandi awal di halaman <strong>Akun Saya</strong> setelah masuk.'
              : ''
          }
        </td>
      </tr>
    </table>
    ${renderFallbackLink('Tautan halaman masuk:', loginUrl)}
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: `Akun PowerPlay 3.0 & SSO Siap Digunakan — ${name}`,
    preheader:
      accountMode === 'created' && initialPassword
        ? `Akun PowerPlay & SSO Photobooth kamu sudah aktif! Email: ${to}`
        : `Pendataan lanyard diterima & akun PowerPlay SSO kamu sudah tertaut.`,
    eyebrow: 'AKUN TERPADU · POWERPLAY SSO',
    heading: 'Akun PowerPlay &amp; Photobooth Kamu Siap!',
    subtitle: 'Satu akun untuk Web PowerPlay 3.0 dan Web Photobooth & Galeri AI.',
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 · Teknik Elektro UNS 2026',
    footerLine2: 'Satu Irama · Satu Suara · Satu Warna',
    hasLogo: attachments.length > 0,
  });

  const textCreds =
    accountMode === 'created' && initialPassword
      ? `Email: ${to} | Kata Sandi Awal: ${initialPassword}`
      : `Email: ${to} (tertaut ke akunmu yang sudah ada)`;

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 · Teknik Elektro UNS',
    subject: `Akun Login PowerPlay 3.0 & SSO Photobooth (${name})`,
    text: `Halo ${name}, pendataan lanyard kamu diterima & akun PowerPlay SSO sudah aktif. ${textCreds}. Masuk di: ${loginUrl} | Photobooth: ${photoboothLoginUrl}`,
    html,
    attachments,
  });
}

/** Sends PowerPlay 3.0 Lanyard payment confirmation & self-service profile settings link */
export async function sendPowerplayLanyardApprovedEmail(params: {
  to: string;
  name: string;
  division: string;
  nim: string;
  profileUrl: string;
  settingsUrl: string;
  loginUrl?: string;
  photoboothLoginUrl?: string;
  initialPassword?: string | null;
  price: number;
}): Promise<{ success: boolean; error?: string }> {
  const { to, name, division, nim, profileUrl, settingsUrl, loginUrl, photoboothLoginUrl, initialPassword, price } = params;
  const formattedPrice = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(price || 0);

  const safeName = escapeHtml(name);
  const safeDivision = escapeHtml(division);
  const safeNim = escapeHtml(nim.toUpperCase());
  const attachments = getInlineLogoAttachment();
  const primaryAccountUrl = loginUrl || settingsUrl;

  const summaryRows = [
    { label: 'Nama', value: safeName },
    { label: 'Divisi', value: safeDivision },
    { label: 'NIM', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:13px;">${safeNim}</span>` },
    { label: 'Status Pembayaran', value: `LUNAS (${escapeHtml(formattedPrice)})`, valueColor: '#15803D' },
    { label: 'Email Login (SSO)', value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:13px;">${escapeHtml(to)}</span>` },
    ...(initialPassword
      ? [
          {
            label: 'Kata Sandi Awal',
            value: `<span style="font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:14.5px; letter-spacing:0.05em;">${escapeHtml(initialPassword)}</span>`,
            valueColor: '#84254F',
          },
        ]
      : [
          {
            label: 'Kata Sandi',
            value: 'Gunakan kata sandi akunmu yang sudah terdaftar',
            valueColor: '#475569',
          },
        ]),
  ];

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      Pembayaran lanyard <strong>PowerPlay 3.0</strong> kamu sudah dikonfirmasi <strong>LUNAS</strong> oleh panitia. Sekarang kamu bisa masuk ke <strong>Akun PowerPlay (SSO)</strong> untuk mengatur <strong>lagu tema (durasi full + lirik)</strong>, <strong>media sosial</strong>, <strong>bio singkat</strong>, dan membuka <strong>Photobooth &amp; Galeri AI</strong> dalam satu klik.
    </p>
    ${renderSummaryRows(summaryRows)}
    ${renderPrimaryButton(loginUrl ? 'Masuk ke Akun Saya (SSO) &rarr;' : 'Atur Lagu &amp; Sosmed Profil Saya &rarr;', primaryAccountUrl)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">
      <tr>
        <td align="center">
          <a href="${escapeHtml(profileUrl)}" target="_blank" style="display:inline-block; padding:10px 20px; border-radius:9px; border:1.5px solid #84254F; color:#84254F; font-size:13.5px; font-weight:700; text-decoration:none; margin:4px;">
            Lihat Kartu Profil Publik &#8599;
          </a>
          <a href="${escapeHtml(settingsUrl)}" target="_blank" style="display:inline-block; padding:10px 20px; border-radius:9px; border:1.5px solid #233958; color:#233958; font-size:13.5px; font-weight:700; text-decoration:none; margin:4px;">
            Tautan Cepat Atur Profil &#8599;
          </a>
          ${photoboothLoginUrl ? `<a href="${escapeHtml(photoboothLoginUrl)}" target="_blank" style="display:inline-block; padding:10px 20px; border-radius:9px; border:1.5px solid #174C48; color:#174C48; font-size:13.5px; font-weight:700; text-decoration:none; margin:4px;">Buka Photobooth &amp; Galeri AI &#8599;</a>` : ''}
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px; background-color:#FAF6EE; border-left:4px solid #84254F; border-radius:6px;">
      <tr>
        <td style="padding:12px 14px; font-size:12.5px; line-height:1.55; color:#475569;">
          <strong style="color:#1E293B;">Catatan Penting:</strong> Simpan email ini baik-baik. Kamu bebas mengganti <strong>Lagu tema, Media Sosial, Bio, dan Kata Sandi</strong> lewat dashboard akunmu. Sedangkan <strong>Nama, Foto Profil, Divisi, NIM, dan Tautan URL QR</strong> bersifat tetap (fix) mengikuti cetak lanyard fisik.
        </td>
      </tr>
    </table>
    ${renderFallbackLink('Tautan masuk akun & pengaturan cepat:', primaryAccountUrl)}
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: `Pembayaran Lanyard PowerPlay 3.0 Lunas — ${name}`,
    preheader: `Pembayaran lanyard atas nama ${name} sudah LUNAS. Masuk ke akun PowerPlay SSO atau atur lagu & media sosial profilmu.`,
    eyebrow: 'LANYARD TERVERIFIKASI · LUNAS',
    heading: 'Lanyard PowerPlay 3.0 Kamu Siap Diproses!',
    subtitle: 'Akun PowerPlay & SSO Photobooth aktif — atur profilmu kapan saja.',
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 · Teknik Elektro UNS 2026',
    footerLine2: 'Satu Irama · Satu Suara · Satu Warna',
    hasLogo: attachments.length > 0,
  });

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 · Teknik Elektro UNS',
    subject: `Pembayaran Lanyard PowerPlay 3.0 Lunas — Akun & Profil (${name})`,
    text: `Halo ${name}, pembayaran lanyard PowerPlay 3.0 kamu telah dikonfirmasi LUNAS (${formattedPrice}). Masuk akun PowerPlay SSO di: ${primaryAccountUrl}${initialPassword ? ` (Sandi awal: ${initialPassword})` : ''} | Atur cepat: ${settingsUrl} | Lihat kartu profil: ${profileUrl}`,
    html,
    attachments,
  });
}

/** Sends PowerPlay 3.0 payment rejection notice with direct profile-locked resubmit link (zero data loss) */
export async function sendPowerplayLanyardRejectedEmail(params: {
  to: string;
  name: string;
  division: string;
  nim: string;
  reason: string;
  resubmitUrl: string;
  price?: number;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const { to, name, division, nim, reason, resubmitUrl, price = 15000 } = params;
  const formattedPrice = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(price);
  const attachments = getInlineLogoAttachment();

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo <strong>${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 14px 0;">
      Panitia telah memeriksa bukti pembayaran lanyard <strong>PowerPlay 3.0</strong> kamu, namun bukti tersebut <strong>belum dapat diverifikasi</strong> sehingga perlu diunggah ulang.
    </p>
    ${renderSummaryRows([
      { label: 'Nama Peserta', value: escapeHtml(name) },
      { label: 'Divisi', value: escapeHtml(division) },
      { label: 'NIM', value: escapeHtml(nim.toUpperCase()) },
      { label: 'Nominal Lanyard', value: escapeHtml(formattedPrice) },
      { label: 'Status', value: 'Perlu Unggah Ulang', valueColor: '#B91C1C' },
    ])}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0; background-color:#FEF2F2; border-left:4px solid #DC2626; border-radius:8px;">
      <tr>
        <td style="padding:13px 15px; font-size:13.5px; line-height:1.58; color:#7F1D1D;">
          <div style="font-weight:800; margin-bottom:4px; color:#991B1B;">Catatan / Alasan dari Panitia:</div>
          ${escapeHtml(reason)}
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0; background-color:#ECFDF5; border-left:4px solid #059669; border-radius:8px;">
      <tr>
        <td style="padding:12px 15px; font-size:13px; line-height:1.55; color:#065F46;">
          <strong>Tenang, data kamu tidak hilang!</strong> Pilihan foto lanyard, email, lagu tema, bio, dan media sosial yang sudah kamu isi sebelumnya tetap tersimpan. Lewat tautan di bawah, kamu <strong>hanya perlu melengkapi bukti pembayaran saja</strong>.
        </td>
      </tr>
    </table>
    ${renderPrimaryButton('Lengkapi Pembayaran Sekarang &rarr;', resubmitUrl)}
    ${renderFallbackLink('Jika tombol tidak terbuka, salin tautan khusus profil kamu berikut ke browser:', resubmitUrl)}
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: `Perlu Unggah Ulang Bukti Pembayaran — ${name}`,
    preheader: `Bukti pembayaran lanyard PowerPlay 3.0 perlu diunggah ulang. Data profilmu tetap tersimpan — klik untuk melengkapi pembayaran.`,
    eyebrow: 'VERIFIKASI PEMBAYARAN · PERLU PERBAIKAN',
    heading: 'Bukti Pembayaran Perlu Diunggah Ulang',
    subtitle: 'Data profil & pilihan fotomu tetap aman — cukup kirim ulang bukti bayar.',
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 · Teknik Elektro UNS 2026',
    footerLine2: 'Satu Irama · Satu Suara · Satu Warna',
    hasLogo: attachments.length > 0,
  });

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 · Teknik Elektro UNS',
    subject: `Perlu Unggah Ulang Bukti Lanyard PowerPlay 3.0 (${name})`,
    text: `Halo ${name}, bukti pembayaran lanyard PowerPlay 3.0 kamu belum dapat diverifikasi.\n\nCatatan panitia: ${reason}\n\nTenang, seluruh data profil & pilihan fotomu tetap tersimpan. Buka tautan khusus ini untuk langsung melengkapi pembayaran ulang tanpa mengisi dari awal:\n${resubmitUrl}`,
    html,
    attachments,
  });
}

/** Sends PowerPlay 3.0 password reset email with secure 1-click reset page link */
export async function sendPasswordResetEmail(params: {
  to: string;
  name?: string | null;
  resetUrl: string;
  expiryMinutes: number;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const { to, name, resetUrl, expiryMinutes } = params;
  const safeName = escapeHtml((name || 'Pengguna').trim());
  const attachments = getInlineLogoAttachment();

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Halo <strong>${safeName}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Kami menerima permintaan untuk mengatur ulang kata sandi akun <strong>PowerPlay 3.0</strong> Anda. Klik tombol di bawah ini untuk membuka halaman pembuatan kata sandi baru:
    </p>
    ${renderPrimaryButton('Atur Ulang Kata Sandi &rarr;', resetUrl)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px; background-color:#FAF6EE; border-left:4px solid #84254F; border-radius:6px;">
      <tr>
        <td style="padding:12px 14px; font-size:12.5px; line-height:1.55; color:#475569;">
          Tautan keamanan ini berlaku selama <strong>${expiryMinutes} menit</strong> dan hanya dapat digunakan satu kali. Jika Anda tidak merasa meminta reset kata sandi, abaikan saja email ini.
        </td>
      </tr>
    </table>
    ${renderFallbackLink('Jika tombol tidak berfungsi, buka tautan berikut di browser:', resetUrl)}
  `;

  const html = renderPowerplayEmailLayout({
    pageTitle: 'Reset Kata Sandi Akun PowerPlay 3.0',
    preheader: `Klik untuk mengatur ulang kata sandi akun PowerPlay 3.0 Anda (berlaku ${expiryMinutes} menit).`,
    eyebrow: 'KEAMANAN AKUN · POWERPLAY 3.0',
    heading: 'Atur Ulang Kata Sandi Anda',
    subtitle: `Tautan pemulihan aman berlaku selama ${expiryMinutes} menit.`,
    bodyHtml,
    footerLine1: 'PowerPlay 3.0 · Teknik Elektro UNS 2026',
    footerLine2: 'Email keamanan otomatis — jangan teruskan tautan ini kepada siapa pun.',
    hasLogo: attachments.length > 0,
  });

  return sendEmail({
    to,
    fromName: 'PowerPlay 3.0 · Teknik Elektro UNS',
    subject: 'Atur Ulang Kata Sandi Akun PowerPlay 3.0',
    text: `Halo ${name || 'Pengguna'}, buka tautan berikut untuk mengatur ulang kata sandi akun PowerPlay 3.0 Anda (berlaku ${expiryMinutes} menit): ${resetUrl}`,
    html,
    attachments,
  });
}
