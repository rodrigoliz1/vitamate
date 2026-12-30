import { config } from '../config.js';
import { emailLogo } from '../services/brand.js';
import { escapeHtml } from '../services/html.js';

export class BrevoDeliveryError extends Error {
  readonly statusCode = 503;
  readonly exposeMessage = true;

  constructor(readonly providerStatus: number, readonly code: 'BREVO_IP_NOT_AUTHORIZED' | 'BREVO_DELIVERY_FAILED') {
    super(providerStatus === 401
      ? 'El servidor de correo no autorizó este entorno. Usaremos un enlace de acceso seguro como respaldo.'
      : 'El servicio de correo no pudo entregar el acceso. Intenta de nuevo en unos minutos.');
  }
}

export class BrevoAuthEmailProvider {
  async sendOtp(input: { email: string; otp: string; preferredName: string }): Promise<void> {
    if (!config.BREVO_API_KEY) throw Object.assign(new Error('El correo de acceso todavía no está configurado.'), { statusCode: 503 });
    const name = escapeHtml(input.preferredName || 'atleta');
    const htmlContent = `<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body style="margin:0;background:#f1f3ec;font-family:Arial,sans-serif;color:#14171a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:28px;overflow:hidden;box-shadow:0 20px 60px rgba(16,18,20,.1)"><tr><td style="padding:28px 36px;background:#101214">${emailLogo(config.PUBLIC_API_URL)}</td></tr><tr><td style="padding:38px 36px"><p style="margin:0 0 8px;color:#4a6b10;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1.4px">Acceso seguro</p><h1 style="font-size:28px;margin:0 0 14px">Hola, ${name}</h1><p style="font-size:16px;line-height:1.6;margin:0 0 24px;color:#565d5b">Usa este código para entrar a VITAMATE. Caduca pronto y sólo puede utilizarse una vez.</p><div style="padding:20px;border-radius:18px;background:#eaf4cf;text-align:center;font-size:34px;font-weight:800;letter-spacing:9px;color:#101214">${escapeHtml(input.otp)}</div><p style="font-size:13px;line-height:1.5;color:#6c7371;margin:24px 0 0">Si no solicitaste este código, ignora el mensaje. VITAMATE nunca te pedirá que lo compartas.</p></td></tr></table></td></tr></table></body></html>`;
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: config.BREVO_SENDER_EMAIL, name: config.BREVO_SENDER_NAME },
        to: [{ email: input.email, name: input.preferredName || undefined }],
        subject: `${input.otp} es tu código de acceso a VITAMATE`,
        htmlContent,
        textContent: `Hola, ${input.preferredName || 'atleta'}. Tu código de acceso a VITAMATE es ${input.otp}. Si no lo solicitaste, ignora este mensaje.`,
        headers: { 'X-Mailin-trackclicks': '0', 'X-Mailin-trackopens': '0' },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      throw new BrevoDeliveryError(
        response.status,
        response.status === 401 ? 'BREVO_IP_NOT_AUTHORIZED' : 'BREVO_DELIVERY_FAILED',
      );
    }
  }
}
