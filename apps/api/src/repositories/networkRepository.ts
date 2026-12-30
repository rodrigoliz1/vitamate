import type { Chat, ChatMessage, ChatSummary, NewPost, QuietGroup, ReactionKind, ReportedContent, ReportReason, SocialAudience, SocialComment, SocialConnection, SocialCounts, SocialNotice, SocialPerson, SocialPost, SocialProfile, SocialThread, StoryGroup, StoryResult, StoryViewerPerson, NewStory } from '@vitamate/domain';
import { callSocial as call } from './socialRepository.js';

export interface ProfileChanges { bio?: string; avatar?: string | null; isOpen?: boolean; searchable?: boolean; quiet?: QuietGroup[] }
export interface NewMessage { id: string; body: string; photo: string | null; replyTo: string | null; ref: { type: 'post'; id: string } | { type: 'story'; id: string } | null }
type Paths = string[];

/** Reglas y permisos viven en la base (migración 0021). */
export const networkRepository = {
  profile: (user: string, other: string, today: string) => call<SocialProfile>('social_profile', { p_user: user, p_other: other, p_today: today }),
  updateProfile: (user: string, changes: ProfileChanges) => call<string | null>('social_update_profile', { p_user: user, p_changes: changes }),
  follow: (user: string, other: string, on: boolean) => call('social_follow', { p_user: user, p_other: other, p_on: on }),
  removeFollower: (user: string, other: string) => call('social_remove_follower', { p_user: user, p_other: other }),
  connections: (user: string, other: string, kind: 'followers' | 'following', offset: number) => call<SocialConnection[]>('social_connections', { p_user: user, p_other: other, p_kind: kind, p_offset: offset }),
  search: (user: string, query: string) => call<SocialConnection[]>('social_search', { p_user: user, p_query: query }),
  suggestions: (user: string) => call<SocialConnection[]>('social_suggestions', { p_user: user }),
  people: (user: string, ids: string[]) => call<SocialConnection[]>('social_people', { p_user: user, p_ids: ids }),
  closeFriends: (user: string) => call<string[]>('social_close_list', { p_user: user }),
  setCloseFriends: (user: string, ids: string[]) => call('social_set_close', { p_user: user, p_people: ids }),
  requestVerification: (user: string, reason: string, link: string | null) => call('social_request_verification', { p_user: user, p_reason: reason, p_link: link }),
  feed: (user: string, author: string | null, before: string | null) => call<SocialPost[]>('social_feed', { p_user: user, p_author: author, p_before: before }),
  post: (user: string, post: string) => call<SocialThread>('social_open_post', { p_user: user, p_post: post }),
  createPost: (user: string, post: NewPost) => call<SocialPost>('social_create_post', { p_user: user, p_post: post }),
  editPost: (user: string, post: string, body: string, audience: SocialAudience) => call<SocialPost>('social_edit_post', { p_user: user, p_post: post, p_body: body, p_audience: audience }),
  savePost: (user: string, post: string, on: boolean) => call('social_save_post', { p_user: user, p_post: post, p_on: on }),
  savedPosts: (user: string) => call<SocialPost[]>('social_saved_posts', { p_user: user }),
  deletePost: (user: string, post: string) => call<Paths>('social_delete_post', { p_user: user, p_post: post }),
  like: (user: string, post: string, on: boolean) => call('social_like', { p_user: user, p_post: post, p_on: on }),
  likers: (user: string, post: string) => call<SocialPerson[]>('social_likers', { p_user: user, p_post: post }),
  comment: (user: string, post: string, body: string, parent: string | null) => call<SocialComment>('social_comment', { p_user: user, p_post: post, p_body: body, p_parent: parent }),
  likeComment: (user: string, comment: string, on: boolean) => call<string | null>('social_like_comment', { p_user: user, p_comment: comment, p_on: on }),
  deleteComment: (user: string, comment: string) => call('social_delete_comment', { p_user: user, p_comment: comment }),
  stories: (user: string) => call<StoryGroup[]>('social_story_rail', { p_user: user }),
  createStory: (user: string, story: NewStory) => call<string>('social_create_story', { p_user: user, p_story: story }),
  deleteStory: (user: string, story: string) => call<Paths>('social_delete_story', { p_user: user, p_story: story }),
  unusedFiles: (user: string, files: string[]) => call<string[]>('social_unused_files', { p_user: user, p_files: files }),
  purgeStories: (user: string) => call<Paths>('social_purge_stories', { p_user: user }),
  seeStory: (user: string, story: string, liked: boolean | null) => call('social_see_story', { p_user: user, p_story: story, p_liked: liked }),
  storyViewers: (user: string, story: string) => call<StoryViewerPerson[]>('social_story_viewers', { p_user: user, p_story: story }),
  answerStory: (user: string, story: string, sticker: number, choice: number | null, body: string | null) => call<Record<string, StoryResult>>('social_answer_story', { p_user: user, p_story: story, p_sticker: sticker, p_choice: choice, p_body: body }),
  chats: (user: string) => call<ChatSummary[]>('social_chats', { p_user: user }),
  chat: (user: string, other: string, before: string | null) => call<Chat>('social_chat', { p_user: user, p_other: other, p_before: before }),
  send: (user: string, other: string, message: NewMessage) => call<ChatMessage>('social_send_message', { p_user: user, p_other: other, p_message: message }),
  readChat: (user: string, other: string, at: string) => call('social_read_chat', { p_user: user, p_other: other, p_at: at }),
  react: (user: string, message: string, kind: ReactionKind | null) => call('social_react', { p_user: user, p_message: message, p_kind: kind }),
  deleteMessage: (user: string, message: string) => call<Paths>('social_delete_message', { p_user: user, p_message: message }),
  chatOptions: (user: string, other: string, options: { muted?: boolean; clear?: boolean }) => call('social_chat_options', { p_user: user, p_other: other, p_muted: options.muted ?? null, p_clear: options.clear ?? false }),
  notices: (user: string) => call<SocialNotice[]>('social_activity_list', { p_user: user }),
  readNotices: (user: string) => call('social_read_notices', { p_user: user }),
  counts: (user: string) => call<SocialCounts>('social_counts', { p_user: user }),
  /** Con `lease`, el aviso queda apartado dos minutos hasta que el teléfono confirme que lo mostró. */
  claimNotices: (user: string, lease = false) => call<SocialNotice[]>('social_claim_notices', { p_user: user, p_lease: lease }),
  shownNotices: (user: string, ids: string[]) => call('social_shown_notices', { p_user: user, p_ids: ids }),
  registerInbox: (user: string, hash: string, english: boolean) => call('social_inbox_register', { p_user: user, p_hash: hash, p_english: english }),
  inboxUser: (hash: string) => call<{ userId: string; english: boolean } | null>('social_inbox_user', { p_hash: hash }),
  revokeInbox: (hash: string) => call('social_inbox_revoke', { p_hash: hash }),
  revokeInboxes: (user: string) => call('social_inbox_revoke_all', { p_user: user }),
  report: (user: string, type: ReportedContent, id: string, reason: ReportReason) => call('social_report', { p_user: user, p_type: type, p_id: id, p_reason: reason }),
};
