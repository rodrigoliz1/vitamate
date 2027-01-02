import type { ProMine, ProMessage, ProScope, ProKind, ProCard, ProCardInfo, ProCredential, ProState, PatientRow, SharedData, PlanState, DietPlan, TrainingPlan, FormQuestion, ProAppointment, AppointmentState, ProHours, CaseRow, SealedPart } from './types.js';

export interface ProMe {
  profile: null | { user_id: string; kinds: ProKind[]; approved: ProKind[]; licensed: boolean; state: ProState; card: ProCardInfo; code: string; open_code: boolean; listed: boolean; plan: string; terms_version: number | null; reason: string | null; submitted_at: string | null; reviewed_at: string | null };
  credentials: ProCredential[]; limits: { plan: string; patients: number | null; members: number; templates: number | null } | null; patients: number;
  orgs: Array<{ id: string; name: string; kind: 'clinic' | 'gym'; logo: string | null; role: 'owner' | 'admin' | 'professional' | 'assistant'; state: 'invited' | 'active' }>; owner: boolean; unseen: number; /** ¿Esta sesión ya pasó el segundo paso? */ secure: boolean; /** Ayuda para redactar: apagada mientras no se apruebe su evaluación. */ drafts: boolean;
}
export interface ProRecord { id: string; area: ProKind; kind: 'history' | 'assessment' | 'measurement' | 'note' | 'document' | 'goal' | 'summary'; replaces: string | null; shared: boolean; team: boolean; day: string; created_at: string; value: Record<string, unknown>; name?: string }
export interface PlanFull<T = DietPlan | TrainingPlan> { id: string; link: string; kind: ProKind; title: string; state: PlanState; version: number; rev: number; starts: string | null; ends: string | null; reviewOn: string | null; draft: T | null; current: T | null; versions: Array<{ version: number; title: string; starts: string; ends: string | null; publishedAt: string }> }
export interface ProTemplate { id: string; kind: 'meal' | 'training' | 'recipe' | 'food' | 'exercise' | 'checkin'; title: string; mine: boolean; org: string | null; updatedAt: string; value: unknown }
export interface ProInvite { id: string; kinds: ProKind[]; scopes: ProScope[]; name: string; note: string; url: string | null; createdAt: string; expiresAt: string; state: 'open' | 'used' | 'revoked' | 'expired' }
export interface ProLook { pro: ProCard; kinds: ProKind[]; scopes: ProScope[] | null; direct: boolean; org: { name: string; kind: string } | null; linked: { id: string; state: string } | null; minor: boolean }
export interface AgendaItem extends ProAppointment { name: string | null; pro: string; proName: string | null }
export interface ProProposal { id: string; kind: ProKind; state: 'open' | 'approved' | 'rejected'; createdAt: string; title: string; detail: string }
export interface ProDashboard { messages: Array<{ link: string; name: string | null; kind: string; at: string }>; answers: Array<{ link: string; name: string | null; day: string; at: string }>; proposals: Array<{ link: string; name: string | null; kind: ProKind; at: string }>; missing: Array<{ link: string; name: string | null; title: string; last: string | null }>; notices: Array<{ id: string; kind: string; link: string | null; at: string; seen: boolean; name: string | null }> }
export interface ProOrg { id: string; role: 'owner' | 'admin' | 'professional' | 'assistant'; org: { name: string; kind: 'clinic' | 'gym'; logo: string | null }; members: Array<{ user: string; name: string | null; role: string; state: string; kinds: ProKind[] | null; patients: number | null }>; patients: Array<{ link: string; name: string | null; pro: string; proName: string | null }> }
export interface StaffPerson { id: string; state: ProState; card: ProCardInfo; kinds: ProKind[]; approved: ProKind[]; licensed: boolean; submittedAt: string | null; reviewedAt: string | null; reason: string | null; plan: string; credentials: ProCredential[] }
/** Cómo se acepta: por una invitación personal, por el código abierto o desde el directorio. */
export type InviteKey = { token: string } | { code: string } | { pro: string };
type PlanSave = { id: string; link: string; kind: ProKind; title: string; rev: number | null; starts: string | null; ends: string | null; reviewOn: string | null; value: DietPlan | TrainingPlan };

/** Las mismas llamadas para el portal y la app. Todo viaja en el cuerpo: en la dirección nunca hay datos de nadie. */
export function proClient(post: <T>(path: string, body: unknown) => Promise<T>) {
  const call = <T,>(name: string) => (body: unknown = {}) => post<T>(`/v1/pro/${name}`, body);
  const with_ = <I, T>(name: string) => (body: I) => post<T>(`/v1/pro/${name}`, body);
  return {
    me: call<ProMe>('me'), saveProfile: with_<{ kinds: ProKind[]; card: ProCardInfo; listed?: boolean; openCode?: boolean; terms?: number }, ProMe>('profile'),
    credential: with_<Partial<ProCredential> & { id: string; remove?: boolean }, ProMe>('credential'), submit: call<ProMe>('submit'),
    staffQueue: with_<{ list: 'open' | 'done' }, { people: StaffPerson[] }>('staff/queue'), staffDecide: with_<{ id: string; state: 'review' | 'verified' | 'rejected' | 'suspended'; valid?: string[]; reason?: string }, void>('staff/decide'),
    invite: with_<{ kinds: ProKind[]; scopes: ProScope[]; name?: string; note?: string; days?: number; org?: string | null }, { id: string; url: string }>('invite'), invites: with_<{ revoke?: string }, { invites: ProInvite[] }>('invites'),
    look: with_<InviteKey, ProLook>('look'), accept: with_<InviteKey & { kinds: ProKind[]; scopes: ProScope[]; agree: true; version: number }, { id: string; state: 'active' | 'requested' }>('accept'),
    answerRequest: with_<{ id: string; accept: boolean }, void>('request'), share: with_<{ id: string; scopes: ProScope[]; version: number }, void>('share'), unlink: with_<{ id: string }, void>('unlink'),
    mine: call<ProMine>('mine'), follow: with_<{ id: string; follow: boolean }, void>('follow'), exportAll: call<Record<string, unknown>>('export'),
    patients: call<{ patients: PatientRow[] }>('patients'), shared: with_<{ id: string; days?: number }, SharedData>('shared'),
    record: with_<{ id: string; link: string; area: ProKind; kind: ProRecord['kind']; replaces?: string | null; shared?: boolean; team?: boolean; day: string; value: Record<string, unknown> }, { id: string }>('record'), records: with_<{ id: string }, { records: ProRecord[]; team: ProRecord[] }>('records'),
    plan: with_<{ id: string; version?: number }, PlanFull>('plan'), savePlan: with_<PlanSave, { id: string; rev: number }>('plan/save'), publishPlan: with_<{ id: string; rev: number }, { version: number; state: PlanState; rev?: number }>('plan/publish'), endPlan: with_<{ id: string }, void>('plan/end'),
    templates: with_<{ kind?: ProTemplate['kind'] }, { templates: ProTemplate[] }>('templates'), saveTemplate: with_<{ id: string; kind: ProTemplate['kind']; title: string; org?: string | null; value: unknown }, { id: string }>('template'), removeTemplate: with_<{ remove: string }, void>('template'),
    form: with_<{ id: string; link: string; title: string; every: string; starts: string; questions: FormQuestion[] } | { id: string; link: string; stop: true }, void>('form'), answer: with_<{ id: string; form: string; day: string; answers: Record<string, string | number | boolean> }, void>('answer'),
    answers: with_<{ id: string }, { forms: Array<{ id: string; title: string; every: string; starts: string; active: boolean; questions: FormQuestion[] }>; answers: Array<{ id: string; form: string; day: string; answers: Record<string, string | number | boolean> }> }>('answers'),
    message: with_<{ id: string; link: string; kind: ProMessage['kind']; text: string; plan?: string | null; file?: ProMessage['file'] }, void>('message'), messages: with_<{ id: string; before?: string }, { name: string | null; ended: boolean; hours: ProHours | null; autoReply: string | null; messages: ProMessage[] }>('messages'), closeRequest: with_<{ id: string; accept: boolean }, void>('request/close'),
    appointment: with_<{ id: string; link?: string; state: AppointmentState; starts?: string; minutes?: number; timezone?: string; modality?: 'in_person' | 'remote'; note?: string }, void>('appointment'), agenda: with_<{ from: string; to: string; org?: string }, { appointments: AgendaItem[] }>('agenda'), busy: with_<{ id: string }, { hours: ProHours | null; busy: Array<{ starts: string; ends: string }> }>('busy'),
    propose: with_<{ id: string; kind: ProKind; title: string; detail: string }, void>('propose'), proposals: with_<{ id: string; decide?: string; accept?: boolean }, { proposals: ProProposal[] }>('proposals'),
    org: with_<{ id?: string; do?: 'create' | 'join' | 'leave' | 'add' | 'remove' | 'role' | 'edit'; name?: string; kind?: 'clinic' | 'gym'; logo?: string; username?: string; user?: string; role?: string }, ProOrg>('org'),
    dashboard: call<ProDashboard>('dashboard'), directory: with_<{ kind?: ProKind; modality?: string; text?: string }, { people: ProCard[] }>('directory'), seen: with_<{ side: 'pro' | 'patient' }, void>('seen'),
    contribute: with_<{ template: string; id: string; version: number } | { revoke: string }, void>('contribute'),
    cases: call<{ cases: CaseRow[] }>('cases'), caseOf: with_<{ id: string }, SealedPart & { files: Record<string, string> | null }>('case'), casePlan: with_<{ id: string; plan: string; version: number }, SealedPart>('case/plan'),
    eraseCases: with_<{ ids: string[]; word: string }, { erased: number }>('case/erase'), backup: with_<{ template?: string }, SealedPart>('backup'),
    restore: with_<SealedPart & { files?: Record<string, string> }, { skipped: boolean }>('restore'), adopt: with_<{ id: string; link: string } | { id: string; link: string; plan: string; version: number }, { added: number; left: number }>('case/adopt'),
    upload: with_<{ folder: 'credential' | 'photo' | 'link' | 'archive'; link?: string; type: string; data: string }, { path: string }>('file/upload'), file: with_<{ path: string }, { url: string }>('file'),
    draft: with_<{ task: 'recipe' | 'message' | 'notes' | 'organize'; text: string }, { text: string }>('draft'),
  };
}
export type ProApi = ReturnType<typeof proClient>;
