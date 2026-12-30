import { config } from '../config.js';
import { socialRepository } from '../repositories/socialRepository.js';
import { emailLogo } from './brand.js';
import { escapeHtml } from './html.js';

interface EmailInput { recipientName: string; senderName: string; senderUsername: string; english: boolean; openUrl: string }

/** El nombre lo escribe cada persona: aquí no puede traer enlaces ni ocupar el correo. */
export function plainName(value: string, fallback: string): string {
  if (/https?:|www\.|\w\.(?:com|mx|net|org|io|app|link|me|co|info)\b|[@/\\<>]/i.test(value)) return fallback;
  const clean = value.replace(/[^\p{L}\p{M}\p{N} '’.-]/gu, '').replace(/\s+/g, ' ').trim();
  return clean.length >= 1 && clean.length <= 40 ? clean : clean.slice(0, 40).trim() || fallback;
}

export function friendRequestEmail({ recipientName, senderName, senderUsername, english, openUrl }: EmailInput): { subject: string; html: string; text: string } {
  const copy = english
    ? { subject: `${senderName} wants to be your friend on VITAMATE`, hello: `Hi, ${recipientName}`, body: `${senderName} (@${senderUsername}) sent you a friend request.`, detail: 'Before accepting you can see who it is. Only your friends see your week; your weight, meals and health data are never shared.', button: 'See the request', off: 'To stop these emails, open Friends, then its settings, and turn off “Email me”.' }
    : { subject: `${senderName} quiere ser tu amistad en VITAMATE`, hello: `Hola, ${recipientName}`, body: `${senderName} (@${senderUsername}) te mandó una solicitud de amistad.`, detail: 'Antes de aceptar puedes ver quién es. Sólo tus amigos ven tu semana; tu peso, comidas y datos de salud nunca se comparten.', button: 'Ver la solicitud', off: 'Para no recibir estos correos, abre Amigos, entra a sus ajustes y apaga «Avisarme por correo».' };
  const html = `<!doctype html><html lang="${english ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#f1f3ec;font-family:Arial,sans-serif;color:#14171a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:24px;overflow:hidden"><tr><td style="padding:26px 32px;background:#101214">${emailLogo(config.PUBLIC_API_URL)}</td></tr><tr><td style="padding:32px"><h1 style="font-size:24px;margin:0 0 12px">${escapeHtml(copy.hello)}</h1><p style="font-size:17px;line-height:1.5;margin:0 0 12px">${escapeHtml(copy.body)}</p><p style="font-size:15px;line-height:1.5;margin:0 0 26px;color:#565d5b">${escapeHtml(copy.detail)}</p><a href="${escapeHtml(openUrl)}" style="display:inline-block;padding:15px 26px;border-radius:14px;background:#afd83a;color:#101214;font-size:16px;font-weight:700;text-decoration:none">${escapeHtml(copy.button)}</a><p style="font-size:13px;line-height:1.5;color:#6c7371;margin:28px 0 0">${escapeHtml(copy.off)}</p></td></tr></table></td></tr></table></body></html>`;
  return { subject: copy.subject, html, text: `${copy.hello}. ${copy.body}\n\n${copy.detail}\n\n${copy.button}: ${openUrl}\n\n${copy.off}` };
}

/** Correo de una solicitud nueva. La base decide si toca; un fallo no afecta a la solicitud. */
export async function emailFriendRequest(sender: string, recipient: string): Promise<void> {
  if (!config.BREVO_API_KEY) return;
  try {
    const claim = await socialRepository.claimRequestEmail(sender, recipient);
    if (!claim) return;
    const email = friendRequestEmail({
      recipientName: plainName(claim.recipient.name, claim.recipient.username),
      senderName: plainName(claim.sender.name, `@${claim.sender.username}`),
      senderUsername: claim.sender.username,
      english: claim.locale === 'en-US',
      openUrl: `${config.PUBLIC_API_URL}/amigos`,
    });
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: config.BREVO_SENDER_EMAIL, name: config.BREVO_SENDER_NAME },
        to: [{ email: claim.email }],
        subject: email.subject, htmlContent: email.html, textContent: email.text,
        headers: { 'X-Mailin-trackclicks': '0', 'X-Mailin-trackopens': '0' },
      }),
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) console.warn('friend request email rejected', response.status);
  } catch (error) {
    // Sin datos personales en el registro.
    console.warn('friend request email failed', (error as { code?: string }).code ?? (error as Error).name);
  }
}
