import { localDateKey, type Chat, type ChatMessage, type ChatSummary, type NewPost, type QuietGroup, type ReactionKind, type ReportedContent, type ReportReason, type SocialAudience, type SocialComment, type SocialConnection, type SocialCounts, type SocialNotice, type SocialPerson, type SocialPost, type SocialProfile, type SocialThread, type StoryGroup } from '@vitamate/domain';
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
  updateProfile: (changes: { bio?: string; avatar?: string | null; isOpen?: boolean; quiet?: QuietGroup[] }) => send('PUT', '/profile', changes),
  connections: async (id: string, kind: 'followers' | 'following', offset = 0) => (await get<{ people: SocialConnection[] }>(`/people/${id}/${kind}?offset=${offset}`)).people,
  follow: (id: string, on: boolean) => send(on ? 'PUT' : 'DELETE', `/follows/${id}`),
  removeFollower: (id: string) => send('DELETE', `/followers/${id}`),
  search: async (value: string) => (await get<{ people: SocialConnection[] }>(`/search${query({ q: value })}`)).people,
  posts: async (author: string | null = null, before: string | null = null) => (await get<{ posts: SocialPost[] }>(`/posts${query({ author, before })}`)).posts,
  post: (id: string) => get<SocialThread>(`/posts/${id}`),
  createPost: (post: NewPost) => send<SocialPost>('POST', '/posts', post),
  deletePost: (id: string) => send('DELETE', `/posts/${id}`),
  like: (post: Pick<SocialPost, 'id' | 'author'>, on: boolean) => send('PUT', `/posts/${post.id}/like`, { on, author: post.author.id }),
  likers: async (id: string) => (await get<{ people: SocialPerson[] }>(`/posts/${id}/likes`)).people,
  comment: (post: Pick<SocialPost, 'id' | 'author'>, body: string) => send<SocialComment>('POST', `/posts/${post.id}/comments`, { body, author: post.author.id }),
  deleteComment: (id: string) => send('DELETE', `/comments/${id}`),
  stories: async () => (await get<{ groups: StoryGroup[] }>('/stories')).groups,
  createStory: (story: { photo: string | null; body: string; tone: number; audience: SocialAudience }) => send('POST', '/stories', story),
  deleteStory: (id: string) => send('DELETE', `/stories/${id}`),
  seeStory: (id: string, liked: boolean | null = null, author?: string) => send('POST', `/stories/${id}/view`, { liked, author }),
  storyViewers: async (id: string) => (await get<{ people: Array<SocialPerson & { liked: boolean }> }>(`/stories/${id}/views`)).people,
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
