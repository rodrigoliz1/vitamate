import { createHash, randomUUID } from 'node:crypto';
import type { VoiceNote, WeekStats } from '@vitamate/domain';
import type { CoachConversationMessage, CoachMemoryUpdate } from '../providers/openaiCoach.js';
import { requireSupabase } from '../services/supabase.js';

export interface StoredCoachMessage extends CoachConversationMessage {
  id: string;
  createdAt: string;
  metadata: { source: 'TEXT' | 'CALL'; callId?: string; startedAt?: string; endedAt?: string; voice?: VoiceNote; photos?: string[]; week?: WeekStats };
}

export interface StoredCoachMemory {
  key: string;
  category: CoachMemoryUpdate['category'];
  content: string;
  importance: number;
  lastConfirmedAt: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function ensureThread(userId: string): Promise<{ id: string; conversationSummary: string; summarizedMessageCount: number; forgottenAt: string | null }> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('coach_threads')
    .upsert({ user_id: userId, updated_at: now }, { onConflict: 'user_id' })
    .select('id,conversation_summary,summarized_message_count,forgotten_at')
    .single();
  if (error) throw error;
  return {
    id: String(data.id),
    conversationSummary: String(data.conversation_summary ?? ''),
    summarizedMessageCount: Number(data.summarized_message_count ?? 0),
    forgottenAt: data.forgotten_at ? String(data.forgotten_at) : null,
  };
}

const photosOf = (metadata: unknown): { photos?: string[] } => { const photos = (metadata as { photos?: unknown } | null)?.photos; return Array.isArray(photos) && photos.length ? { photos: photos.filter((path): path is string => typeof path === 'string') } : {}; };

export async function loadCoachState(userId: string, messageLimit = 10): Promise<{
  threadId: string;
  messages: StoredCoachMessage[];
  memories: StoredCoachMemory[];
  conversationSummary: string;
  totalMessageCount: number;
  summarizedMessageCount: number;
  forgottenAt: string | null;
}> {
  const supabase = requireSupabase();
  const thread = await ensureThread(userId);
  const [{ data: messageRows, error: messageError }, { data: memoryRows, error: memoryError }, { count: messageCount, error: countError }] = await Promise.all([
    supabase.from('coach_messages').select('id,role,content,created_at,source,call_id,started_at,ended_at,metadata').eq('thread_id', thread.id).order('created_at', { ascending: false }).limit(messageLimit),
    supabase.from('coach_memories').select('memory_key,category,content,importance,last_confirmed_at,expires_at').eq('user_id', userId).eq('active', true).order('importance', { ascending: false }).order('last_confirmed_at', { ascending: false }).limit(40),
    supabase.from('coach_messages').select('id', { count: 'exact', head: true }).eq('thread_id', thread.id),
  ]);
  if (messageError) throw messageError;
  if (memoryError) throw memoryError;
  if (countError) throw countError;
  const now = Date.now();
  return {
    threadId: thread.id,
    messages: (messageRows ?? []).reverse().map((row) => ({
      id: String(row.id),
      role: row.role as StoredCoachMessage['role'],
      content: String(row.content),
      createdAt: String(row.created_at),
      metadata: { source: row.source === 'CALL' ? 'CALL' : 'TEXT', ...(row.call_id ? { callId: String(row.call_id) } : {}), ...(row.started_at ? { startedAt: String(row.started_at) } : {}), ...(row.ended_at ? { endedAt: String(row.ended_at) } : {}), ...photosOf(row.metadata) },
    })),
    memories: (memoryRows ?? [])
      .filter((row) => !row.expires_at || new Date(String(row.expires_at)).getTime() > now)
      .map((row) => ({
        key: String(row.memory_key),
        category: row.category as StoredCoachMemory['category'],
        content: String(row.content),
        importance: Number(row.importance),
        lastConfirmedAt: String(row.last_confirmed_at),
      })),
    conversationSummary: thread.conversationSummary,
    totalMessageCount: messageCount ?? 0,
    summarizedMessageCount: thread.summarizedMessageCount,
    forgottenAt: thread.forgottenAt,
  };
}

export async function loadMessagesForCoachSummary(threadId: string, limit = 30): Promise<StoredCoachMessage[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from('coach_messages').select('id,role,content,created_at,source,call_id,started_at,ended_at').eq('thread_id', threadId).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).reverse().map((row) => ({ id: String(row.id), role: row.role as StoredCoachMessage['role'], content: String(row.content), createdAt: String(row.created_at), metadata: { source: row.source === 'CALL' ? 'CALL' : 'TEXT', ...(row.call_id ? { callId: String(row.call_id) } : {}), ...(row.started_at ? { startedAt: String(row.started_at) } : {}), ...(row.ended_at ? { endedAt: String(row.ended_at) } : {}) } }));
}

export async function persistCoachSummary(input: { userId: string; threadId: string; summary: string; summarizedMessageCount: number }): Promise<void> {
  const { error } = await requireSupabase().from('coach_threads').update({
    conversation_summary: input.summary,
    summarized_message_count: input.summarizedMessageCount,
    summary_updated_at: new Date().toISOString(),
  }).eq('id', input.threadId).eq('user_id', input.userId);
  if (error) throw error;
}

export async function persistCoachExchange(input: {
  userId: string;
  threadId: string;
  clientMessage?: { id?: string; content: string; createdAt?: string; voice?: VoiceNote; photos?: string[] };
  assistantContent: string;
  memoryUpdates: CoachMemoryUpdate[];
  /** Lo que acompaña a la respuesta, por si el teléfono se quedó sin recibirla. */
  extras?: { actions?: unknown; quickReplies?: string[] };
}): Promise<{ userMessage: StoredCoachMessage; assistantMessage: StoredCoachMessage; memoryUpdated: boolean }> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const userMessage: StoredCoachMessage = {
    id: input.clientMessage?.id && uuidPattern.test(input.clientMessage.id) ? input.clientMessage.id : randomUUID(),
    role: 'user',
    content: input.clientMessage?.content.trim() || 'Mensaje enviado a VITACOACH',
    createdAt: input.clientMessage?.createdAt ?? now,
    metadata: { source: 'TEXT', ...(input.clientMessage?.voice ? { voice: input.clientMessage.voice } : {}), ...(input.clientMessage?.photos?.length ? { photos: input.clientMessage.photos } : {}) },
  };
  const assistantMessage: StoredCoachMessage = { id: randomUUID(), role: 'assistant', content: input.assistantContent, createdAt: now, metadata: { source: 'TEXT' } };
  const { error: messageError } = await supabase.from('coach_messages').upsert([
    { id: userMessage.id, user_id: input.userId, thread_id: input.threadId, role: userMessage.role, content: userMessage.content, created_at: userMessage.createdAt, source: 'TEXT', metadata: userMessage.metadata },
    { id: assistantMessage.id, user_id: input.userId, thread_id: input.threadId, role: assistantMessage.role, content: assistantMessage.content, created_at: assistantMessage.createdAt, source: 'TEXT', metadata: { source: 'TEXT', replyTo: userMessage.id, ...input.extras } },
  ]);
  if (messageError) throw messageError;

  let memoryUpdated = false;
  for (const update of input.memoryUpdates.slice(0, 3)) {
    if (update.operation === 'delete') {
      const { error } = await supabase.from('coach_memories').update({ active: false, last_confirmed_at: now }).eq('user_id', input.userId).eq('memory_key', update.key);
      if (error) throw error;
      memoryUpdated = true;
      continue;
    }
    const expiresAt = update.ttlDays === null ? null : new Date(Date.now() + update.ttlDays * 86_400_000).toISOString();
    const { error } = await supabase.from('coach_memories').upsert({
      user_id: input.userId,
      memory_key: update.key,
      category: update.category,
      content: update.content,
      importance: update.importance,
      confidence: update.confidence,
      sensitivity: update.category === 'health_context' ? 'health' : 'standard',
      source_message_id: userMessage.id,
      active: true,
      last_confirmed_at: now,
      expires_at: expiresAt,
    }, { onConflict: 'user_id,memory_key' });
    if (error) throw error;
    memoryUpdated = true;
  }

  const { error: threadError } = await supabase.from('coach_threads').update({ updated_at: now, last_message_at: now }).eq('id', input.threadId).eq('user_id', input.userId);
  if (threadError) throw threadError;
  return { userMessage, assistantMessage, memoryUpdated };
}

export async function listCoachMessages(userId: string, limit: number, before?: string): Promise<StoredCoachMessage[]> {
  const supabase = requireSupabase();
  const thread = await ensureThread(userId);
  let query = supabase.from('coach_messages').select('id,role,content,created_at,source,call_id,started_at,ended_at,metadata').eq('thread_id', thread.id).order('created_at', { ascending: false }).limit(limit);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).reverse().map((row) => ({ id: String(row.id), role: row.role as StoredCoachMessage['role'], content: String(row.content), createdAt: String(row.created_at), metadata: { source: row.source === 'CALL' ? 'CALL' : 'TEXT', ...(row.call_id ? { callId: String(row.call_id) } : {}), ...(row.started_at ? { startedAt: String(row.started_at) } : {}), ...(row.ended_at ? { endedAt: String(row.ended_at) } : {}), ...((row.metadata as { voice?: VoiceNote } | null)?.voice ? { voice: (row.metadata as { voice: VoiceNote }).voice } : {}), ...photosOf(row.metadata), ...((row.metadata as { week?: WeekStats } | null)?.week ? { week: (row.metadata as { week: WeekStats }).week } : {}) } }));
}

/** La respuesta a un mensaje, si ya está lista. */
export async function findCoachReply(userId: string, messageId: string): Promise<{ assistantMessage: StoredCoachMessage; actions: unknown[]; quickReplies: string[]; photos: string[] } | null> {
  const db = requireSupabase().from('coach_messages').select('id,content,created_at,metadata').eq('user_id', userId);
  const { data, error } = await db.eq('role', 'assistant').contains('metadata', { replyTo: messageId }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: asked } = await requireSupabase().from('coach_messages').select('metadata').eq('user_id', userId).eq('id', messageId).maybeSingle();
  const extras = data.metadata as { actions?: unknown; quickReplies?: unknown };
  return { assistantMessage: { id: String(data.id), role: 'assistant', content: String(data.content), createdAt: String(data.created_at), metadata: { source: 'TEXT' } }, actions: Array.isArray(extras.actions) ? extras.actions : [], quickReplies: Array.isArray(extras.quickReplies) ? extras.quickReplies.filter((item): item is string => typeof item === 'string') : [], photos: photosOf(asked?.metadata).photos ?? [] };
}

const fixedId = (seed: string): string => { const hash = createHash('sha256').update(seed).digest('hex'); return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`; };
/** VITACOACH retoma la plática. El id sale de la persona y el día: nunca hay dos iguales. */
export async function persistFollowUp(userId: string, content: string): Promise<{ id: string; content: string }> {
  const thread = await ensureThread(userId);
  const now = new Date().toISOString();
  const id = fixedId(`checkin:${userId}:${now.slice(0, 10)}`);
  const { error } = await requireSupabase().from('coach_messages').upsert({ id, user_id: userId, thread_id: thread.id, role: 'assistant', content, created_at: now, source: 'TEXT', metadata: { source: 'TEXT' } }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw error;
  return { id, content };
}

/** Un resumen por semana aunque lo pidan dos teléfonos: el id sale de la persona y la semana. */
export async function persistWeeklyMessage(userId: string, content: string, week: WeekStats): Promise<StoredCoachMessage> {
  const thread = await ensureThread(userId);
  const id = fixedId(`weekly:${userId}:${week.week}`);
  const message: StoredCoachMessage = { id, role: 'assistant', content, createdAt: new Date().toISOString(), metadata: { source: 'TEXT', week } };
  const db = requireSupabase();
  const { error } = await db.from('coach_messages').upsert({ id, user_id: userId, thread_id: thread.id, role: 'assistant', content, created_at: message.createdAt, source: 'TEXT', metadata: message.metadata }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw error;
  const { data } = await db.from('coach_messages').select('content,created_at').eq('id', id).eq('user_id', userId).maybeSingle();
  return data ? { ...message, content: String(data.content), createdAt: String(data.created_at) } : message;
}

export async function persistCoachCallTranscript(input: {
  userId: string;
  callId: string;
  startedAt: string;
  endedAt: string;
  turns: Array<{ id: string; role: 'user' | 'assistant'; content: string; createdAt: string }>;
}): Promise<StoredCoachMessage[]> {
  const turns = input.turns
    .filter((turn) => uuidPattern.test(turn.id) && turn.content.trim())
    .slice(0, 200);
  if (!turns.length) return [];
  const thread = await ensureThread(input.userId);
  const rows = turns.map((turn) => ({
    id: turn.id,
    user_id: input.userId,
    thread_id: thread.id,
    role: turn.role,
    content: turn.content.trim().slice(0, 6000),
    created_at: turn.createdAt,
    source: 'CALL',
    call_id: input.callId,
    started_at: input.startedAt,
    ended_at: input.endedAt,
    is_final: true,
    metadata: { source: 'CALL', call_id: input.callId, started_at: input.startedAt, ended_at: input.endedAt },
  }));
  const db = requireSupabase();
  const { error } = await db.from('coach_messages').upsert(rows, { onConflict: 'id' });
  if (error) throw error;
  await db.from('coach_threads').update({ updated_at: input.endedAt, last_message_at: input.endedAt }).eq('id', thread.id).eq('user_id', input.userId);
  return rows.map((row) => ({ id: row.id, role: row.role, content: row.content, createdAt: row.created_at, metadata: { source: 'CALL', callId: input.callId, startedAt: input.startedAt, endedAt: input.endedAt } }));
}

export async function seedCoachMemories(userId: string, memories: Array<{
  key: string;
  category: CoachMemoryUpdate['category'];
  content: string;
  importance: number;
  confidence: number;
  expiresAt: string | null;
  updatedAt: string;
}>): Promise<void> {
  if (!memories.length) return;
  const supabase = requireSupabase();
  const rows = memories.slice(0, 40).map((memory) => ({
    user_id: userId,
    memory_key: memory.key,
    category: memory.category,
    content: memory.content,
    importance: memory.importance,
    confidence: memory.confidence,
    sensitivity: memory.category === 'health_context' ? 'health' : 'standard',
    active: true,
    last_confirmed_at: memory.updatedAt,
    expires_at: memory.expiresAt,
  }));
  const { error } = await supabase.from('coach_memories').upsert(rows, { onConflict: 'user_id,memory_key' });
  if (error) throw error;
}

/** La conversación y su resumen se borran juntos: si no, el resumen la seguiría contando. Devuelve las notas de voz y las fotos que ya nadie usa. */
export async function clearCoachConversation(userId: string, forget: boolean): Promise<string[]> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error: threadError } = await supabase.from('coach_threads').upsert({ user_id: userId, conversation_summary: '', summarized_message_count: 0, updated_at: now, cleared_at: now, ...(forget ? { forgotten_at: now } : {}) }, { onConflict: 'user_id' });
  if (threadError) throw threadError;
  if (forget) {
    const { error } = await supabase.from('coach_memories').delete().eq('user_id', userId);
    if (error) throw error;
  }
  const { data, error } = await supabase.from('coach_messages').delete().eq('user_id', userId).select('metadata');
  if (error) throw error;
  // La fila puede escribirla la propia persona: sólo se borra lo que está en su carpeta.
  return (data ?? []).flatMap(({ metadata }) => [(metadata as { voice?: VoiceNote } | null)?.voice?.clip, ...(photosOf(metadata).photos ?? [])]).filter((file): file is string => typeof file === 'string' && file.startsWith(`${userId}/`) && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:m4a|wav|jpg)$/.test(file));
}

/** Con estas fechas, los otros teléfonos quitan lo que se borró aquí. */
export async function coachClearedAt(userId: string): Promise<{ clearedAt: string | null; forgottenAt: string | null }> {
  const { data, error } = await requireSupabase().from('coach_threads').select('cleared_at,forgotten_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { clearedAt: data?.cleared_at ? String(data.cleared_at) : null, forgottenAt: data?.forgotten_at ? String(data.forgotten_at) : null };
}
