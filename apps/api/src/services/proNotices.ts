import { deactivateNotificationDevice, notificationDevicesForUser } from '../repositories/notificationRepository.js';
import { apnsConfigured, deadToken, sendApplePush } from './apns.js';
import { requireSupabase } from './supabase.js';

/** Se leen con la pantalla bloqueada: dicen que hay algo, nunca qué ni de quién. */
const TEXTS: Record<string, [string, string]> = {
  message: ['Tienes un mensaje nuevo.', 'You have a new message.'], request: ['Te pidieron un cambio.', 'You have a change request.'], help: ['Alguien te pidió ayuda.', 'Someone asked for help.'], request_answer: ['Respondieron a tu solicitud.', 'Your request was answered.'],
  plan_new: ['Tienes un plan nuevo.', 'You have a new plan.'], plan_updated: ['Tu plan se actualizó.', 'Your plan was updated.'], plan_ended: ['Un plan terminó.', 'A plan has ended.'], plan_followed: ['Empezaron a seguir un plan.', 'A plan is being followed.'], plan_paused: ['Pausaron un plan.', 'A plan was paused.'],
  form_new: ['Tienes un seguimiento por contestar.', 'You have a check-in to answer.'], answer: ['Hay respuestas nuevas de un seguimiento.', 'There are new check-in answers.'], proposal: ['Hay una propuesta por revisar.', 'There is a proposal to review.'],
  patient_new: ['Alguien aceptó tu invitación.', 'Someone accepted your invitation.'], patient_request: ['Tienes una solicitud nueva.', 'You have a new request.'], pro_accepted: ['Tu profesional aceptó tu solicitud.', 'Your professional accepted your request.'], unlinked: ['Una relación terminó.', 'A connection has ended.'],
  appointment_requested: ['Te pidieron una cita.', 'You have an appointment request.'], appointment_proposed: ['Te propusieron una cita.', 'An appointment was proposed.'], appointment_confirmed: ['Una cita quedó confirmada.', 'An appointment was confirmed.'], appointment_cancelled: ['Una cita se canceló.', 'An appointment was cancelled.'], appointment_soon: ['Tienes una cita en las próximas 24 horas.', 'You have an appointment in the next 24 hours.'],
  verified: ['Tu cuenta profesional quedó verificada.', 'Your professional account is verified.'], rejected: ['Revisa tu solicitud profesional.', 'Check your professional application.'], suspended: ['Hay un aviso sobre tu cuenta profesional.', 'There is a notice about your professional account.'], org_invite: ['Te invitaron a un equipo.', 'You were invited to a team.'],
};
export const proNoticeText = (kind: string, english: boolean): string | null => TEXTS[kind]?.[english ? 1 : 0] ?? null;

/** Nunca hace fallar la acción que originó el aviso. Sin teléfono registrado se queda en la bandeja. */
export async function pushPro(people: string[]): Promise<void> {
  if (!apnsConfigured()) return;
  await Promise.all([...new Set(people)].map(async (person) => {
    try {
      const devices = await notificationDevicesForUser(person);
      if (!devices.length) return;
      const [{ data }, { data: profile }] = await Promise.all([requireSupabase().rpc('pro_notices_take', { p_user: person, p: {} }), requireSupabase().from('profiles').select('locale').eq('id', person).maybeSingle()]);
      const english = (profile as { locale?: string } | null)?.locale === 'en-US';
      for (const notice of (data as { notices: Array<{ id: string; side: 'pro' | 'patient'; kind: string }> } | null)?.notices ?? []) {
        const body = proNoticeText(notice.kind, english);
        if (!body) continue;
        await Promise.all(devices.map(async (device) => {
          const result = await sendApplePush({ token: device.token, environment: device.environment, title: notice.side === 'pro' ? 'VITAMATE PRO' : 'VITAMATE', body, path: notice.side === 'pro' ? '/pro' : '/mis-profesionales', thread: 'vitamate.pro', id: `pro.${notice.id}` }).catch((error: Error) => ({ status: 0, reason: error.message }));
          if (deadToken(result)) await deactivateNotificationDevice(device.id);
        }));
      }
    } catch (error) { console.warn('pro push failed', (error as Error).name); }
  }));
}

/** Citas de las próximas 24 horas. La base aparta cada una, así que repetirlo no avisa dos veces. */
export async function remindPro(): Promise<number> {
  const { data, error } = await requireSupabase().rpc('pro_remind', {});
  if (error) throw new Error(error.message);
  const tell = (data as { tell: string[] } | null)?.tell ?? [];
  await pushPro(tell);
  return tell.length;
}
