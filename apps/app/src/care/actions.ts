import { barbell, bookOutline, footsteps, heart, journal, leaf, moon, nutrition, people, sparkles, sunny, water } from 'ionicons/icons';
import type { Habit, HabitSize, Quit, QuitEvent } from '@vitamate/domain';

export interface CareActions {
  saveHabit(habit: Habit): void; deleteHabit(id: string): void; logHabit(id: string, day: string, size: HabitSize | null): void;
  saveQuit(quit: Quit): void; deleteQuit(id: string): void; addQuitEvent(event: QuitEvent): void; deleteQuitEvent(id: string): void;
}
export const HABIT_ART: Record<string, string> = { water, footsteps, barbell, book: bookOutline, leaf, moon, nutrition, journal, sunny, people, sparkles, heart };
export const newId = () => crypto.randomUUID();
export const callTo = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
