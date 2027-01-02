import type { RolloverRequest, RolloverState } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import { z } from "zod";

import { type ClassDraft, classDraft } from "./model";

const referenceSchema = z.object({
  planId: z.uuid(),
  commandId: z.uuid(),
  attempted: z.boolean(),
  // References saved before revision tracking can still be opened.
  revision: z.string().optional(),
});
export type RolloverReference = z.infer<typeof referenceSchema>;

export function currentPreview(state: RolloverState, id: string, revision: string, now: number) {
  return (
    state.id === id &&
    state.revision === revision &&
    state.status === "preview" &&
    !state.stale &&
    Date.parse(state.expires_at) > now
  );
}

export function canResumeAttempt(state: RolloverState, reference: RolloverReference) {
  return (
    currentPreview(state, reference.planId, reference.revision ?? state.revision, Date.now()) &&
    state.can_confirm &&
    !state.blocking_issues?.length
  );
}

export function readRolloverReference(key: string): RolloverReference | null {
  try {
    const result = referenceSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function writeRolloverReference(key: string, value: RolloverReference | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function restoreRolloverDraft(request: RolloverRequest, classes: Row[]) {
  const source = classes.filter((row) => row.school_year_id === request.source_school_year_id);
  const drafts: ClassDraft[] = source.map((row) => {
    const id = String(row.id);
    const transition = request.classes?.find(
      (item) => item.source_class_id === id && item.default_for_source !== false,
    );
    return {
      ...classDraft(row),
      ...transition,
      outcome: transition
        ? "transfer"
        : request.graduate_class_ids?.includes(id)
          ? "graduate"
          : "skip",
    };
  });
  for (const transition of request.classes ?? []) {
    if (transition.default_for_source === false)
      drafts.push({ ...transition, key: crypto.randomUUID(), outcome: "transfer" });
  }
  const byName = new Map(
    drafts.filter((row) => row.outcome === "transfer").map((row) => [row.target_name, row.key]),
  );
  const destinations = Object.fromEntries(
    (request.student_destinations ?? []).map((row) => [
      row.student_id,
      row.target_class_name == null
        ? null
        : (byName.get(row.target_class_name) ?? row.target_class_name),
    ]),
  );
  return { drafts, destinations };
}
