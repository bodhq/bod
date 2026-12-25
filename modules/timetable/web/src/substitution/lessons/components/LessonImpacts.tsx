import type { AgendaImpact } from "@bod/api-client/types.gen";

import { useTranslation } from "@bod/core";

function impactLabel(impact: AgendaImpact) {
  if (impact.disposition === "restricted")
    return impact.blocking ? "substitute.restricted" : "substitute.reviewRelated";
  if (impact.source_type === "classbook_entries") {
    if (impact.blocking && impact.disposition === "requires_correction")
      return "substitute.correction";
    if (!impact.blocking && impact.disposition === "update_draft") return "substitute.updateDraft";
  }
  if (impact.source_type === "resource_reservations") {
    if (impact.blocking && impact.disposition === "conflict") return "substitute.reservation";
    if (!impact.blocking && impact.disposition === "review") return "substitute.reviewReservation";
  }
  return impact.blocking ? "substitute.related" : "substitute.reviewRelated";
}

// pro dopady zmeny hodiny, pred potvrzenim zachovej viditelne konflikty.
export function LessonImpacts({ impacts }: { impacts: AgendaImpact[] }) {
  const { t } = useTranslation("timetable");
  const messages = new Map(
    impacts.map((impact) => [impactLabel(impact), impact.blocking] as const),
  );
  return Array.from(messages, ([key, blocking]) => (
    <p key={key}>{blocking ? <strong>{t(key)}</strong> : t(key)}</p>
  ));
}
