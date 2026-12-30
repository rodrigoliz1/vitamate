import assert from 'node:assert/strict';
import test from 'node:test';
import { challengeStanding, daysLeft, isUsername, normalizeUsername, rankWeek, socialActivity, suggestedTarget, type EngagementHistory, type SocialChallenge } from '../src/index';

const NOW = new Date(2026, 11, 30, 10, 0);
const at = (offset: number) => new Date(2026, 11, 30 + offset, 9, 0).toISOString();
const person = (name: string, score: number | null, status: 'joined' | 'invited' = 'joined') => ({ id: name, username: name, name, status, score });
const challenge = (patch: Partial<SocialChallenge>): SocialChallenge => ({ id: 'c', mode: 'together', metric: 'sessions', target: 10, startsOn: '2026-12-28', endsOn: '2027-01-03', status: 'joined', finished: false, creator: null, members: [], ...patch });

test('normaliza usernames escritos como nombre', () => {
  assert.equal(normalizeUsername(' @José María '), 'jose_maria');
  assert.equal(isUsername('ro'), false);
  assert.equal(isUsername('1rodrigo'), false);
  assert.equal(isUsername('rodrigo_96'), true);
});

test('sólo comparte conteos por día, nunca pesos ni alimentos', () => {
  const history = {
    profile: { weeklyTrainingDays: 4, weightKg: 81.7 }, nutritionTarget: null, sleepEntries: [],
    weightEntries: [{ id: 'w', weightKg: 81.7, recordedAt: at(-1) }],
    meals: [{ id: 'a', name: 'Pozole', mealType: 'lunch', calories: 911, proteinG: 1, carbohydratesG: 1, fatG: 1, occurredAt: at(0) }, { id: 'b', name: 'Pozole', mealType: 'lunch', calories: 911, proteinG: 1, carbohydratesG: 1, fatG: 1, occurredAt: at(-60) }],
    workoutSessions: [{ id: 's', workoutTitle: 'Pierna', completedAt: at(-1), durationMinutes: 50, exerciseResults: [] }],
  } as unknown as EngagementHistory;
  const result = socialActivity(history, NOW);
  assert.deepEqual(result.days, [
    { day: '2026-12-29', sessions: 1, minutes: 50, meals: 0, active: true },
    { day: '2026-12-30', sessions: 0, minutes: 0, meals: 1, active: true },
  ]);
  assert.equal(result.streak, 2);
  assert.equal(result.streakUntil, '2026-12-31');
  assert.doesNotMatch(JSON.stringify(result), /Pozole|911|81\.7|Pierna/);
});

test('reto en equipo suma y reto de plan promedia', () => {
  const team = challengeStanding(challenge({ members: [person('Ana', 6), person('Beto', 4), person('Caro', null, 'invited')] }));
  assert.equal(team.total, 10);
  assert.equal(team.done, true);
  assert.equal(challengeStanding(challenge({ metric: 'plan', target: null, members: [person('Ana', 100), person('Beto', 50)] })).total, 75);
});

test('competencia respeta empates y sólo declara ganador al terminar', () => {
  const members = [person('Ana', 5), person('Beto', 5), person('Caro', 1)];
  const live = challengeStanding(challenge({ mode: 'versus', members }));
  assert.deepEqual(live.ranking.map(({ place }) => place), [1, 1, 3]);
  assert.equal(live.winners.length, 0);
  assert.deepEqual(challengeStanding(challenge({ mode: 'versus', finished: true, members })).winners.map(({ name }) => name), ['Ana', 'Beto']);
  assert.equal(challengeStanding(challenge({ mode: 'versus', finished: true, members: [person('Ana', 0)] })).winners.length, 0);
});

test('la semana premia cumplir el plan propio, no entrenar más', () => {
  const people = [{ id: '1', username: 'a', name: 'Seis de siete', sessions: 6, weeklyTarget: 7 }, { id: '2', username: 'b', name: 'Dos de dos', sessions: 2, weeklyTarget: 2 }];
  assert.equal(rankWeek(people)[0].name, 'Dos de dos');
  assert.equal(daysLeft('2026-12-31', '2026-12-30'), 2);
  assert.equal(daysLeft('2026-12-29', '2026-12-30'), 0);
  assert.equal(suggestedTarget('sessions', 3, 14), 18);
});
