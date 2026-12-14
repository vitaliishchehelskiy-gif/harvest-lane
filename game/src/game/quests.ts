import { BALANCE, ItemId } from '../config';
import type { Quest, QuestKind } from './state';
import type { World } from './world';

const Q = BALANCE.quests;
/** Rotation keeps tasks varied: hands-on harvesting, selling, serving fast, keeping a streak, investing. */
const ROTATION: QuestKind[] = ['sell', 'harvest', 'fast', 'upgrade', 'sell', 'combo', 'harvest', 'fast'];

function pick<T>(arr: T[], seed: number): T { return arr[Math.abs(seed * 2654435761 | 0) % arr.length]; }

function makeQuest(w: World): Quest {
  const s = w.s;
  const n = s.questsDone;
  const cost = w.currentZone?.cost ?? BALANCE.zones[BALANCE.zones.length - 1].cost;
  const reward = Math.max(Q.minReward, Math.round((cost * Q.rewardShare) / 5) * 5);
  const kind = ROTATION[n % ROTATION.length];
  if (kind === 'sell') {
    const items = w.sellableItems();
    const item = pick(items, n + 7);
    const pricey = BALANCE.items[item].price >= 20;
    return { kind, item, goal: Math.min(30, (pricey ? 3 : 6) + Math.floor(n * (pricey ? 0.6 : 1.2))), progress: 0, reward };
  }
  if (kind === 'harvest') {
    const items = [...w.producers.values()].filter((p) => w.isUnlocked(p.id) && w.hasOutlet(p.def.product)).map((p) => p.def.product);
    const item = pick(items, n + 3);
    return { kind, item, goal: Math.min(30, 8 + n), progress: 0, reward };
  }
  if (kind === 'fast') return { kind, goal: Math.min(12, 3 + Math.floor(n / 2)), progress: 0, reward };
  if (kind === 'combo') return { kind, goal: Math.min(BALANCE.customers.comboMax, 4 + Math.floor(n / 3)), progress: 0, reward };
  return { kind: 'upgrade', goal: Math.min(3, 1 + Math.floor(n / 6)), progress: 0, reward };
}

/** Gives the next task once onboarding is over. */
export function ensureQuest(w: World) {
  const s = w.s;
  if (s.quest || s.tutorial < 4 || s.zoneIndex < Q.firstAfterZone) return;
  s.quest = makeQuest(w);
}

export function questDone(q: Quest | null): boolean { return !!q && q.progress >= q.goal; }

/** `amount` is a count, except for combo tasks where it is the current streak. */
export function questProgress(w: World, kind: QuestKind, amount = 1, item?: ItemId) {
  const q = w.s.quest;
  if (!q || questDone(q) || q.kind !== kind || (q.item && q.item !== item)) return;
  q.progress = Math.min(q.goal, kind === 'combo' ? Math.max(q.progress, amount) : q.progress + amount);
  if (questDone(q)) w.events.push({ type: 'questReady' });
}

export function claimQuest(w: World): number {
  const q = w.s.quest;
  if (!q || !questDone(q)) return 0;
  w.addMoney(q.reward);
  w.s.questsDone++;
  w.s.quest = null;
  w.events.push({ type: 'questClaim', amount: q.reward });
  ensureQuest(w);
  return q.reward;
}
