import { localDateKey, type Chat, type ChatMessage, type ChatSummary, type MusicTrack, type NewPost, type QuietGroup, type ReactionKind, type ReportedContent, type ReportReason, type SocialAudience, type SongResult, type SocialComment, type SocialConnection, type SocialCounts, type SocialNotice, type SocialPerson, type SocialPost, type SocialProfile, type SocialThread, type StoryGroup, type StoryResult, type StoryViewerPerson, type NewStory } from '@vitamate/domain';
import { request } from './api';

const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1/social${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const get = <T>(path: string) => request<T>(`/v1/social${path}`);
const query = (values: Record<string, string | null | undefined>) => {
  const entries = Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
};

export interface NewChatMessage { id: string; body: string; photo: string | null; replyTo: string | null; ref: { type: 'post' | 'story'; id: string } | null }

export const networkApi = {
  uploadPhoto: async (photo: string) => (await send<{ path: string }>('POST', '/media', { photo })).path,
  profile: (id: string) => get<SocialProfile>(`/people/${id}?today=${localDateKey()}`),
  updateProfile: (changes: { bio?: string; avatar?: string | null; isOpen?: boolean; searchable?: boolean; quiet?: QuietGroup[] }) => send('PUT', '/profile', changes),
  connections: async (id: string, kind: 'followers' | 'following', offset = 0) => (await get<{ people: SocialConnection[] }>(`/people/${id}/${kind}?offset=${offset}`)).people,
  follow: (id: string, on: boolean) => send(on ? 'PUT' : 'DELETE', `/follows/${id}`),
  removeFollower: (id: string) => send('DELETE', `/followers/${id}`),
  search: async (value: string) => (await get<{ people: SocialConnection[] }>(`/search${query({ q: value })}`)).people,
  people: async (ids: string[]) => (await send<{ people: SocialConnection[] }>('POST', '/people', { ids })).people,
  closeFriends: async () => (await get<{ ids: string[] }>('/close')).ids,
  setCloseFriends: (ids: string[]) => send('PUT', '/close', { ids }),
  requestVerification: (reason: string, link: string | null) => send('POST', '/verification', { reason, link }),
  posts: async (author: string | null = null, before: string | null = null) => (await get<{ posts: SocialPost[] }>(`/posts${query({ author, before })}`)).posts,
  post: (id: string) => get<SocialThread>(`/posts/${id}`),
  createPost: (post: NewPost) => send<SocialPost>('POST', '/posts', post),
  editPost: (id: string, body: string, audience: SocialAudience) => send<SocialPost>('PUT', `/posts/${id}`, { body, audience }),
  savePost: (id: string, on: boolean) => send('PUT', `/posts/${id}/save`, { on }),
  saved: async () => (await get<{ posts: SocialPost[] }>('/saved')).posts,
  deletePost: (id: string) => send('DELETE', `/posts/${id}`),
  like: (post: Pick<SocialPost, 'id' | 'author'>, on: boolean) => send('PUT', `/posts/${post.id}/like`, { on, author: post.author.id }),
  likers: async (id: string) => (await get<{ people: SocialPerson[] }>(`/posts/${id}/likes`)).people,
  comment: (post: Pick<SocialPost, 'id' | 'author'>, body: string, replyTo: SocialComment | null = null) => send<SocialComment>('POST', `/posts/${post.id}/comments`, { body, author: post.author.id, ...(replyTo ? { parentId: replyTo.id, replyTo: replyTo.author.id } : {}) }),
  likeComment: (id: string, on: boolean) => send('PUT', `/comments/${id}/like`, { on }),
  deleteComment: (id: string) => send('DELETE', `/comments/${id}`),
  tracks: async () => (await get<{ tracks: MusicTrack[] }>('/tracks')).tracks,
  songs: async (value: string) => (await get<{ songs: SongResult[] }>(`/songs${query({ q: value })}`)).songs,
  stories: async () => (await get<{ groups: StoryGroup[] }>('/stories')).groups,
  videoTicket: (frames: string[]) => send<{ path: string; url: string }>('POST', '/media/video', { frames }),
  answerStory: async (id: string, author: string, answer: { sticker: number; choice?: number; body?: string }) => (await send<{ results: Record<string, StoryResult> }>('POST', `/stories/${id}/answer`, { author, ...answer })).results,
  createStory: (story: NewStory) => send<{ id: string }>('POST', '/stories', story),
  deleteStory: (id: string) => send('DELETE', `/stories/${id}`),
  seeStory: (id: string, liked: boolean | null = null, author?: string) => send('POST', `/stories/${id}/view`, { liked, author }),
  storyViewers: async (id: string) => (await get<{ people: StoryViewerPerson[] }>(`/stories/${id}/views`)).people,
  chats: async () => (await get<{ chats: ChatSummary[] }>('/chats')).chats,
  chat: (id: string, before: string | null = null) => get<Chat>(`/chats/${id}${query({ before })}`),
  sendMessage: (id: string, message: NewChatMessage) => send<ChatMessage>('POST', `/chats/${id}/messages`, message),
  readChat: (id: string, at: string) => send('POST', `/chats/${id}/read`, { at }),
  chatOptions: (id: string, options: { muted?: boolean; clear?: boolean }) => send('PUT', `/chats/${id}`, options),
  react: (id: string, kind: ReactionKind | null) => send('PUT', `/messages/${id}/reaction`, { kind }),
  deleteMessage: (id: string) => send('DELETE', `/messages/${id}`),
  notices: async () => (await get<{ notices: SocialNotice[] }>('/notices')).notices,
  readNotices: () => send('POST', '/notices/read'),
  claimNotices: () => send<{ notices: SocialNotice[]; counts: SocialCounts }>('POST', '/notices/claim', { lease: true }),
  shownNotices: (ids: string[]) => send('POST', '/notices/shown', { ids }),
  revokeInboxes: () => send('DELETE', '/inbox'),
  inboxKey: async (english: boolean) => (await send<{ token: string }>('POST', '/inbox', { english })).token,
  report: (type: ReportedContent, id: string, reason: ReportReason) => send('POST', '/reports', { type, id, reason }),
};
