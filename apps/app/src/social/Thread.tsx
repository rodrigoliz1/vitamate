import { useRef, useState, type FormEvent } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { arrowUp, heart } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, type SocialComment, type SocialPerson } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { ago, PostCard, ReportSheet, SharePost } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { Avatar, Name, SheetFrame, useSubmit } from './ui';
import { useHiddenTabs } from './useHiddenTabs';

export function ThreadPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const [say, toast] = useToast();
  const { data: post, error, refresh, update } = useRemote(`post:${id}`, () => networkApi.post(id));
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<SocialComment | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [likers, setLikers] = useState<SocialPerson[] | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { busy, submit } = useSubmit();
  useIonViewDidEnter(() => { void refresh(); }, [id]);
  useHiddenTabs();
  const myId = social.overview?.me?.id ?? '';
  const send = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !post) return;
    void submit(async () => {
      try {
        const comment = await networkApi.comment(post, body);
        update((current) => ({ ...current, comments: current.comments + 1, thread: [...current.thread, comment] }));
        setText('');
        if (field.current) field.current.style.height = 'auto';
        workoutHaptics.tap();
        requestAnimationFrame(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }));
      } catch (reason) { say(errorText(reason)); }
    });
  };
  const drop = (comment: string) => update((current) => ({ ...current, comments: Math.max(0, current.comments - 1), thread: current.thread.filter((item) => item.id !== comment) }));
  const mine = chosen?.author.id === myId || post?.author.id === myId;
  return <IonPage className="app-page chat-page"><IonContent fullscreen scrollY={false}><main className="chat-shell"><NavBar title="Publicación" />
    <div className="thread-scroll" ref={scroller}>{!post ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall rows={1} /> : <>
      <PostCard open post={post} myId={myId} onChange={(next) => update((current) => ({ ...current, ...next }))} onRemoved={() => router.canGoBack() ? router.goBack() : router.push('/social', 'back', 'replace')} onShare={() => setSharing(true)} onMessage={say} />
      {post.likes > 0 && <button type="button" className="likers-link" onClick={() => void networkApi.likers(id).then(setLikers, (reason) => say(errorText(reason)))}><IonIcon icon={heart} />{post.likes === 1 ? 'A 1 persona le gusta' : t`A ${post.likes} personas les gusta`}</button>}
      <section className="comments">{post.thread.length ? post.thread.map((comment) => <article key={comment.id}><button type="button" aria-label={t`Abrir a ${comment.author.name}`} onClick={() => router.push(`/social/persona/${comment.author.id}`)}><Avatar person={comment.author} size={36} /></button><div role="button" tabIndex={0} aria-label="Opciones del comentario" onClick={() => setChosen(comment)} onKeyDown={(event) => { if (event.key === 'Enter') setChosen(comment); }}><strong translate="no">{comment.author.name}</strong><p translate="no">{comment.body}</p><small>{ago(comment.createdAt)}</small></div></article>) : <p className="social-note">Sé la primera persona en comentar.</p>}</section></>}</div>
    <form className="chat-composer" onSubmit={send}><div className="chat-field"><textarea ref={field} rows={1} maxLength={500} value={text} aria-label="Escribe un comentario" placeholder="Escribe un comentario" onChange={(event) => { setText(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} /></div><button type="submit" className="chat-send" aria-label="Enviar" disabled={!text.trim() || busy || !post} onPointerDown={(event) => event.preventDefault()}>{busy ? <IonSpinner /> : <IonIcon icon={arrowUp} />}</button></form>
  </main></IonContent>
    <IonActionSheet isOpen={Boolean(chosen) && !reporting} onDidDismiss={() => setChosen(null)} buttons={[
      ...(mine ? [{ text: 'Eliminar comentario', role: 'destructive', handler: () => { const target = chosen; if (target) void networkApi.deleteComment(target.id).then(() => drop(target.id), (reason) => say(errorText(reason))); } }] : []),
      ...(chosen && chosen.author.id !== myId ? [{ text: 'Reportar comentario', role: 'destructive', handler: () => { const target = chosen.id; window.setTimeout(() => setReporting(target), 250); } }] : []),
      { text: 'Cancelar', role: 'cancel' }]} />
    {reporting && <ReportSheet open type="comment" id={reporting} onClose={() => setReporting(null)} onDone={() => { drop(reporting); setReporting(null); say('Gracias por avisarnos. Ya no verás esto.'); }} />}
    <Sheet open={sharing} onClose={() => setSharing(false)}>{post && <SharePost post={post} friends={social.overview?.friends ?? []} onClose={() => setSharing(false)} onSent={say} />}</Sheet>
    <Sheet open={Boolean(likers)} onClose={() => setLikers(null)}>{likers && <SheetFrame title="Me gusta" onClose={() => setLikers(null)}><div className="settings-group">{likers.map((person) => <div className="settings-row social-row" key={person.id}><button type="button" className="social-open" onClick={() => { setLikers(null); router.push(`/social/persona/${person.id}`); }}><Avatar person={person} /><Name person={person} /></button></div>)}</div></SheetFrame>}</Sheet>{toast}</IonPage>;
}
