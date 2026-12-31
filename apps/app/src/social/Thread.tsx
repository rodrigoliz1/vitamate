import { useEffect, useRef, useState, type FormEvent } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { useBack } from '../services/useBack';
import { arrowUp, closeOutline, heart, heartOutline, pin as pinIcon } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, threadComments, type SocialComment, type SocialPerson } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { MentionHints } from './Mentions';
import { ago, PostCard, Rich, ReportSheet, SharePost } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { Avatar, burst, centerOf, Name, SheetFrame, useSubmit, Verified } from './ui';
import { useHiddenTabs } from './useHiddenTabs';

export function ThreadPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  useHiddenTabs();
  return <Thread key={id} id={id} social={social} />;
}

/** La publicación con su conversación. Como hoja, sobre un reel, sólo lleva los comentarios. */
export function Thread({ id, social, onClose, onCount }: { id: string; social: SocialState; onClose?(): void; onCount?(count: number): void }) {
  const sheet = Boolean(onClose);
  const router = useIonRouter();
  const goBack = useBack();
  const [say, toast] = useToast();
  const { data: post, error, refresh, update } = useRemote(`post:${id}`, () => networkApi.post(id));
  const [text, setText] = useState('');
  const [replying, setReplying] = useState<SocialComment | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [chosen, setChosen] = useState<SocialComment | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [likers, setLikers] = useState<SocialPerson[] | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { busy, submit } = useSubmit();
  useIonViewDidEnter(() => { void refresh(); }, [id]);
  const count = post?.comments;
  const counted = useRef(onCount);
  counted.current = onCount;
  useEffect(() => { if (count !== undefined) counted.current?.(count); }, [count]);
  const myId = social.overview?.me?.id ?? '';
  // La mención que se puso sola se quita o se cambia mientras nadie la haya editado.
  const prefix = useRef('');
  const clearPrefix = () => { const last = prefix.current; prefix.current = ''; if (last) setText((current) => current.trim() === last.trim() ? '' : current); };
  const answer = (comment: SocialComment) => {
    clearPrefix();
    setReplying(comment);
    // Al responder a una respuesta se menciona a quien la escribió, como en cualquier hilo.
    if (comment.parentId && comment.author.id !== myId) { const mention = `@${comment.author.username} `; prefix.current = mention; setText((current) => current.trim() ? current : mention); }
    field.current?.focus();
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !post) return;
    void submit(async () => {
      try {
        const comment = await networkApi.comment(post, body, replying);
        update((current) => ({ ...current, comments: current.comments + 1, thread: [...current.thread, comment] }));
        setText('');
        setReplying(null);
        if (comment.parentId) setOpen((current) => [...current, comment.parentId as string]);
        if (field.current) field.current.style.height = 'auto';
        workoutHaptics.tap();
        window.setTimeout(() => document.getElementById(`comentario-${comment.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
      } catch (reason) { say(errorText(reason)); }
    });
  };
  const like = async (comment: SocialComment) => {
    const on = !comment.liked;
    const apply = (liked: boolean) => update((current) => ({ ...current, thread: current.thread.map((item) => item.id === comment.id ? { ...item, liked, likes: Math.max(0, (comment.likes ?? 0) + (liked === comment.liked ? 0 : liked ? 1 : -1)) } : item) }));
    apply(on);
    if (on) workoutHaptics.tap();
    try { await networkApi.likeComment(comment.id, on); } catch (reason) { apply(!on); say(errorText(reason)); }
  };
  const pin = async (comment: SocialComment) => {
    const on = !comment.pinned;
    const apply = (pinned: boolean) => update((current) => ({ ...current, thread: current.thread.map((item) => item.id === comment.id ? { ...item, pinned } : item) }));
    apply(on);
    workoutHaptics.tap();
    try { await networkApi.pinComment(comment.id, on); if (on) scroller.current?.querySelector('.comments')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); say(on ? 'Comentario fijado.' : 'Ya no está fijado.'); } catch (reason) { apply(!on); say(errorText(reason)); }
  };
  const drop = (comment: string) => update((current) => ({ ...current, comments: Math.max(0, current.comments - current.thread.filter((item) => item.id === comment || item.parentId === comment).length), thread: current.thread.filter((item) => item.id !== comment && item.parentId !== comment) }));
  const mine = chosen?.author.id === myId || post?.author.id === myId;
  // Quien ya participa en la conversación y tus amigos.
  const mentionable = [...new Map([...(post ? [post.author, ...post.thread.map(({ author }) => author)] : []), ...(social.overview?.friends ?? [])].filter((person) => person.id !== myId).map((person) => [person.id, person])).values()];
  const threads = threadComments(post?.thread ?? []);
  const row = (comment: SocialComment) => <article key={comment.id} id={`comentario-${comment.id}`}><button type="button" aria-label={t`Abrir a ${comment.author.name}`} onClick={() => router.push(`/social/persona/${comment.author.id}`)}><Avatar person={comment.author} size={comment.parentId ? 28 : 36} /></button>
    <div>{comment.pinned && <small className="comment-pin"><IonIcon icon={pinIcon} aria-hidden="true" />Fijado</small>}<div className="comment-text" role="button" tabIndex={0} aria-label="Opciones del comentario" onClick={() => setChosen(comment)} onKeyDown={(event) => { if (event.key === 'Enter') setChosen(comment); }}><strong translate="no">{comment.author.name}<Verified person={comment.author} />{comment.author.id === post?.author.id && <i className="comment-author" translate="yes">Autor</i>}</strong><p translate="no"><Rich text={comment.body} /></p></div>
      <span className="comment-line"><small>{ago(comment.createdAt)}</small>{Boolean(comment.likes) && <small>{comment.likes === 1 ? '1 me gusta' : t`${comment.likes ?? 0} me gusta`}</small>}<button type="button" onClick={() => answer(comment)}>Responder</button></span></div>
    <button type="button" className={`comment-like${comment.liked ? ' is-liked' : ''}`} aria-pressed={Boolean(comment.liked)} aria-label={comment.liked ? 'Quitar me gusta' : 'Me gusta'} onClick={(event) => { if (!comment.liked) burst(centerOf(event.currentTarget), heart); void like(comment); }}><IonIcon icon={comment.liked ? heart : heartOutline} /></button></article>;
  const body = <main className="chat-shell">{onClose ? <header className="comments-head"><h2>{count ? t`Comentarios: ${count}` : 'Comentarios'}</h2><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header> : <NavBar title="Publicación" />}
    <div className="thread-scroll" ref={scroller}>{!post ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall rows={1} /> : <>
      {!sheet && <PostCard open post={post} myId={myId} onChange={(next) => update((current) => ({ ...current, ...next, thread: current.thread, comments: current.comments }))} onRemoved={() => goBack('/social')} onShare={() => setSharing(true)} onMessage={say} />}
      {!sheet && post.likes > 0 && <button type="button" className="likers-link" onClick={() => void networkApi.likers(id).then(setLikers, (reason) => say(errorText(reason)))}><IonIcon icon={heart} />{post.likes === 1 ? 'A 1 persona le gusta' : t`A ${post.likes} personas les gusta`}</button>}
      <section className="comments">{threads.length ? threads.map(({ replies, ...comment }) => {
        const shown = open.includes(comment.id) || replies.length < 3 ? replies : [];
        return <div className="comment-thread" key={comment.id}>{row(comment)}{replies.length > 0 && <div className="comment-replies">{shown.map(row)}{!shown.length && <button type="button" className="comment-more" onClick={() => setOpen((current) => [...current, comment.id])}>{t`Ver ${replies.length} respuestas`}</button>}</div>}</div>;
      }) : <p className="social-note">Sé la primera persona en comentar.</p>}</section></>}</div>
    <form className="chat-composer" onSubmit={send}><MentionHints text={text} people={mentionable} onPick={(next) => { setText(next); field.current?.focus(); }} />{replying && <div className="chat-reply"><span><strong translate="no">{replying.author.name}<Verified person={replying.author} /></strong><small translate="no">{replying.body}</small></span><button type="button" aria-label="Quitar respuesta" onClick={() => { clearPrefix(); setReplying(null); }}><IonIcon icon={closeOutline} /></button></div>}<div className="chat-field"><textarea ref={field} rows={1} maxLength={500} value={text} aria-label="Escribe un comentario" placeholder={replying ? 'Escribe una respuesta' : 'Escribe un comentario'} onChange={(event) => { setText(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} /></div><button type="submit" className="chat-send" aria-label="Enviar" disabled={!text.trim() || busy || !post} onPointerDown={(event) => event.preventDefault()}>{busy ? <IonSpinner /> : <IonIcon icon={arrowUp} />}</button></form>
  </main>;
  const extras = <>
    <IonActionSheet isOpen={Boolean(chosen) && !reporting} onDidDismiss={() => setChosen(null)} buttons={[
      { text: 'Responder', handler: () => { const target = chosen; if (target) window.setTimeout(() => answer(target), 320); } },
      ...(chosen && !chosen.parentId && post?.author.id === myId ? [{ text: chosen.pinned ? 'Quitar de fijados' : 'Fijar comentario', handler: () => { void pin(chosen); } }] : []),
      { text: 'Copiar', handler: () => { if (chosen) void navigator.clipboard.writeText(chosen.body).then(() => say('Copiado.'), () => say('No pudimos copiarlo.')); } },
      ...(mine ? [{ text: 'Eliminar comentario', role: 'destructive', handler: () => { const target = chosen; if (target) void networkApi.deleteComment(target.id).then(() => drop(target.id), (reason) => say(errorText(reason))); } }] : []),
      ...(chosen && chosen.author.id !== myId ? [{ text: 'Reportar comentario', role: 'destructive', handler: () => { const target = chosen.id; window.setTimeout(() => setReporting(target), 250); } }] : []),
      { text: 'Cancelar', role: 'cancel' }]} />
    {reporting && <ReportSheet open type="comment" id={reporting} onClose={() => setReporting(null)} onDone={() => { drop(reporting); setReporting(null); say('Gracias por avisarnos. Ya no verás esto.'); }} />}
    <Sheet open={sharing} onClose={() => setSharing(false)}>{post && <SharePost post={post} friends={social.overview?.friends ?? []} onClose={() => setSharing(false)} onSent={say} />}</Sheet>
    <Sheet open={Boolean(likers)} onClose={() => setLikers(null)}>{likers && <SheetFrame title="Me gusta" onClose={() => setLikers(null)}><div className="settings-group">{likers.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="social-open" onClick={() => { setLikers(null); router.push(`/social/persona/${person.id}`); }}><Avatar person={person} /><Name person={person} /></button></div>)}</div></SheetFrame>}</Sheet>{toast}</>;
  return sheet ? <div className="comments-sheet">{body}{extras}</div> : <IonPage className="app-page chat-page"><IonContent fullscreen scrollY={false}>{body}</IonContent>{extras}</IonPage>;
}
