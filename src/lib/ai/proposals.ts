// Turns a validated model result into backend-checked proposals (docs/ARCHITECTURE.md section 5.3 steps 5 and 6).
// The model supplies assessments; ownership of ids, dates, expectation and the preview score all come from here.
import type { AiTurnResultV1 } from "@/contracts/ai-turn";
import type { ProposalPreview } from "@/contracts/chat";
import { deriveExpectation, type ExpectationField } from "@/lib/fields/expectation";
import { daysBetween, planAssessment, type Assessment } from "@/lib/scoring";
import { randomUUID } from "node:crypto";

export const MAX_BACKDATE_DAYS = 31;

export type ProposalField = ExpectationField & { name: string; difficulty: number };
export type ServerWarning = { code: "field_not_found" | "date_unclear" | "other"; message: string };

export type BuiltProposals = {
  /** The model's result with everything that referenced an unknown field removed. */
  turn: AiTurnResultV1;
  proposals: ProposalPreview[];
  warnings: ServerWarning[];
};

export function buildProposals(input: { turn: AiTurnResultV1; fields: readonly ProposalField[]; today: string; newId?: () => string }): BuiltProposals {
  const { turn, today } = input;
  const newId = input.newId ?? randomUUID;
  const byId = new Map(input.fields.map((f) => [f.id, f]));
  const known = (id: string) => byId.has(id);
  const warnings: ServerWarning[] = [];

  const proposals: ProposalPreview[] = [];
  const keptScores: AiTurnResultV1["proposedScores"] = [];
  const seen = new Set<string>();

  for (const p of turn.proposedScores) {
    const field = byId.get(p.fieldId);
    if (!field) {
      warnings.push({ code: "field_not_found", message: "A proposal referred to a field that does not exist and was ignored." });
      continue;
    }
    // The date belongs to the ASSESSMENT, not to the activity: one message can say "yesterday I skipped the gym"
    // and "today I trained", and both share the activity key. Falling back to the activity's date before today
    // is what made today's session land on yesterday.
    const stated = p.localDate ?? turn.detectedActivities.find((a) => a.key === p.activityKey)?.localDate;
    const localDate = stated ?? today;
    if (localDate > today || daysBetween(localDate, today) > MAX_BACKDATE_DAYS) {
      warnings.push({ code: "date_unclear", message: `${field.name}: the day is in the future or more than ${MAX_BACKDATE_DAYS} days back, so it was ignored.` });
      continue;
    }
    const duplicate = `${p.fieldId}|${p.activityKey}|${localDate}`;
    if (seen.has(duplicate)) continue;
    seen.add(duplicate);
    const expectation = deriveExpectation(field.id, input.fields, localDate);

    const assessment: Assessment = { completion: p.completion, partialRatio: p.partialRatio, excuseCategory: p.excuseCategory };
    // A proposal only becomes an entry once the user accepts it, so a stated miss is the user's own statement:
    // it counts even when no schedule exists for that day. Dropping it here is why no negative score ever
    // appeared for a field without a weekly schedule.
    let outcome = planAssessment({ difficulty: field.difficulty, expectation, assessment, source: "user" });
    if (outcome.kind === "invalid") {
      // "excused" with a reason that cannot excuse: it is a plain miss (the reason stays in the reasoning).
      warnings.push({ code: "other", message: `${field.name}: only illness, injury or an emergency excuses a miss, so it is counted as a miss.` });
      outcome = planAssessment({ difficulty: field.difficulty, expectation, assessment: { ...assessment, completion: "missed" }, source: "user" });
    }
    if (outcome.kind === "invalid") continue; // unreachable: a plain "missed" can never be invalid; narrows the type for the code below
    if (outcome.kind === "skip") {
      if (outcome.reason === "no_expectation") warnings.push({ code: "other", message: `${field.name}: nothing was expected that day, so a miss is not counted.` });
      // Kept for completeness: with user authority a stated miss is only skipped on a planned rest day.
      if (outcome.reason === "planned_rest") warnings.push({ code: "other", message: `${field.name}: it was a planned rest day, so a miss is not counted.` });
      continue; // "unknown" is silent: the reply or missingInformation already asks
    }

    keptScores.push(p);
    proposals.push({
      proposalId: newId(), fieldId: field.id, fieldName: field.name, activityKey: p.activityKey, localDate,
      completion: outcome.completion, partialRatio: outcome.partialRatio as ProposalPreview["partialRatio"], excuseCategory: p.excuseCategory ?? null, expectation,
      previewScore: outcome.score, reasoning: p.reasoning, evidence: p.evidence, confidence: p.confidence, decision: "pending",
    });
  }

  const filtered: AiTurnResultV1 = {
    ...turn,
    requiresConfirmation: true, // policy ask_always: the model can never lower this
    affectedFieldIds: turn.affectedFieldIds.filter(known),
    subfieldEvents: turn.subfieldEvents.filter((e) => known(e.fieldId) && known(e.parentFieldId)),
    proposedScores: keptScores,
    missingInformation: turn.missingInformation.map((m) => (m.fieldId !== null && !known(m.fieldId) ? { ...m, fieldId: null } : m)),
    notesSuggestions: turn.notesSuggestions.filter((n) => n.fieldId === null || known(n.fieldId)),
  };
  return { turn: filtered, proposals, warnings: warnings.slice(0, 10) };
}
