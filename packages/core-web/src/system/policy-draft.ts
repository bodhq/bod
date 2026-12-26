import type { PolicyRead } from "@bod/api-client";

export function policyDraft(policy: PolicyRead) {
  return {
    purpose: policy.purpose ?? "",
    lawful_basis: policy.lawful_basis ?? "",
    source: policy.source ?? "",
    recipients: (policy.recipients ?? []).join("\n"),
    retention_rule: policy.retention_rule ?? "",
    days: policy.retention_days?.toString() ?? "",
  };
}

export const policyLabels = {
  purpose: "system.purpose",
  lawful_basis: "system.lawfulBasis",
  source: "system.source",
  recipients: "system.recipients",
  retention_rule: "system.retentionRule",
  days: "system.fixedDays",
} as const;

type Draft = ReturnType<typeof policyDraft>;
type Field = keyof Draft;

// pravidlo a pocet dni tvori jeden celek, nespojujeme je ze dvou ruznych verzi
const groups: Field[][] = [
  ["purpose"],
  ["lawful_basis"],
  ["source"],
  ["recipients"],
  ["retention_rule", "days"],
];

export function comparePolicy(original: PolicyRead, draft: Draft, current: PolicyRead) {
  const base = policyDraft(original);
  const remote = policyDraft(current);
  const merged = { ...draft };
  const changed: Field[] = [];
  const conflicts: Field[] = [];
  for (const group of groups) {
    if (!group.some((key) => remote[key] !== base[key])) continue;
    changed.push(...group);
    if (
      group.some((key) => draft[key] !== base[key]) &&
      group.some((key) => draft[key] !== remote[key])
    ) {
      conflicts.push(...group);
    } else {
      for (const key of group) merged[key] = remote[key];
    }
  }
  return { changed, conflicts, remote, merged };
}
