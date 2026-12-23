// Builds the bounded, minimal context for one model call (Master Prompt sections 10 and 12). Pure: callers load the data.
// Breadth is the user's choice per provider:
//   current_conversation  fields only (needed to map ids), no profile, memory or history
//   memory_summary        + profile goals and confirmed memory
//   broader_relevant      + recent confirmed entries and current trends
// Everything is JSON-encoded, so user-written text can never break out of its string and read as instructions.
export type ContextBreadth = "current_conversation" | "memory_summary" | "broader_relevant";
export type ExpectedToday = "scheduled" | "planned_rest" | "none";

export type ContextField = {
  id: string; parentId: string | null; name: string; difficulty: number; goal: string | null; expectedToday: ExpectedToday; trend: number | null;
};
export type ContextProfile = {
  displayName: string | null; aboutMe: string | null; mainPurpose: string | null; shortTermGoals: string | null;
  longTermGoals: string | null; habitsToStrengthen: string | null; areasToChange: string | null;
};
export type ContextEntry = { localDate: string; fieldId: string; completion: string; score: number | null };
export type ContextInput = {
  breadth: ContextBreadth; today: string; weekday: string; timezone: string;
  fields: ContextField[]; profile: ContextProfile | null;
  memory: { category: string; content: string }[];
  recentEntries: ContextEntry[];
  /**
   * Entries already recorded for the last few days, at every breadth. Without this the model cannot tell
   * "I already logged today's gym" from "this is new", so it re-proposes the same session — and re-proposing
   * it for yesterday is exactly how a recorded day gets duplicated.
   */
  alreadyRecorded?: ContextEntry[];
};
export type BuiltContext = { text: string; chars: number; truncated: boolean };

export const DEFAULT_CONTEXT_BUDGET = 14_000;

const clip = (value: string | null, max: number): string | null => (value === null ? null : value.length > max ? `${value.slice(0, max - 1)}\u2026` : value);
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

type Limits = { recent: number; memory: number; profileClip: number; goalClip: number; fieldShare: number };
const STEPS: Partial<Limits>[] = [
  {}, { recent: 15 }, { recent: 0 }, { memory: 8 }, { memory: 0 }, { profileClip: 150 }, { goalClip: 0 },
  { fieldShare: 0.8 }, { fieldShare: 0.6 }, { fieldShare: 0.4 }, { fieldShare: 0.2 },
];

export function buildContext(input: ContextInput, budget: number = DEFAULT_CONTEXT_BUDGET): BuiltContext {
  const limits: Limits = { recent: 40, memory: 20, profileClip: 400, goalClip: 200, fieldShare: 1 };
  const render = (): string => {
    const fields = input.fields.slice(0, Math.max(5, Math.ceil(input.fields.length * limits.fieldShare)));
    const body: Record<string, unknown> = {
      today: input.today,
      weekday: input.weekday,
      timezone: input.timezone,
      fields: fields.map((f) => ({
        id: f.id, parentId: f.parentId, name: clip(f.name, 80), difficulty: f.difficulty,
        goal: limits.goalClip > 0 ? clip(f.goal, limits.goalClip) : undefined,
        expectedToday: f.expectedToday,
        trend: input.breadth === "broader_relevant" ? round1(f.trend) : undefined,
      })),
    };
    if (input.breadth !== "current_conversation") {
      const p = input.profile;
      body.profile = p && {
        aboutMe: clip(p.aboutMe, limits.profileClip), mainPurpose: clip(p.mainPurpose, limits.profileClip),
        shortTermGoals: clip(p.shortTermGoals, limits.profileClip), longTermGoals: clip(p.longTermGoals, limits.profileClip),
        habitsToStrengthen: clip(p.habitsToStrengthen, limits.profileClip), areasToChange: clip(p.areasToChange, limits.profileClip),
      };
      body.memory = input.memory.slice(0, limits.memory).map((m) => ({ category: m.category, content: clip(m.content, 300) }));
    }
    if (input.breadth === "broader_relevant") body.recentEntries = input.recentEntries.slice(0, limits.recent);
    // Always present: a handful of rows is cheap and it is the only way the model knows what is already done.
    if (input.alreadyRecorded && input.alreadyRecorded.length > 0) body.alreadyRecorded = input.alreadyRecorded.slice(0, 24);
    return JSON.stringify(body);
  };

  let text = render();
  let truncated = false;
  for (const step of STEPS.slice(1)) {
    if (text.length <= budget) break;
    Object.assign(limits, step);
    truncated = true;
    text = render();
  }
  return { text, chars: text.length, truncated };
}
