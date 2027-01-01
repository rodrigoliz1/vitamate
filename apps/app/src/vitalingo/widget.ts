import { useEffect } from 'react';
import { uiLanguage } from '@vitamate/domain';
import { courseLangs, lingoDailyWord, lingoDayShift, lingoFlag, lingoReading } from '@vitamate/domain/lingo';
import { widgetBridge, widgetsAvailable } from '../services/widgets';
import { useLingo } from './store';

let sent = '';
/** Contrato con `LingoSummary` en LingoWidget.swift. Sólo cruza a iOS si algo cambió. */
export default function LingoWidgetSync({ userId, ready }: { userId: string | null; ready: boolean }): null {
  const { progress, profile, today } = useLingo(userId);
  useEffect(() => {
    if (!widgetsAvailable || !ready) return;
    const { course } = profile;
    const next = profile.onboarded ? JSON.stringify({
      english: uiLanguage() === 'en', day: today, flag: lingoFlag(course), streak: progress.streak, active: [...progress.days].sort().slice(-10), xp: progress.today.xp, goal: profile.goal,
      words: Array.from({ length: 14 }, (_, index) => { const day = lingoDayShift(today, index); const found = lingoDailyWord(course, day); return { day, ...found, reading: lingoReading(courseLangs(course).to, found.word) || undefined }; }),
    }) : '';
    if (next === sent) return;
    sent = next;
    void widgetBridge.lingo({ summary: next }).catch(() => { sent = '-'; });
  }, [progress, profile, today, ready]);
  return null;
}
