import type { useCycleSequence } from "../hooks/useCycleSequence";

import {
  Badge,
  DayNavigator,
  dateLabel,
  monday,
  PanelHeader,
  SupportingText,
  useTranslation,
} from "@bod/core";
import { type ReactNode, useState } from "react";

import { cyclePreview, cycleWeek } from "../cycle";

type Model = Pick<
  ReturnType<typeof useCycleSequence>,
  "dirty" | "valid" | "anchor" | "phases" | "code"
>;

export function CyclePreview({
  model,
  actions,
  empty,
  embedded,
}: {
  model: Model;
  actions?: ReactNode;
  empty?: boolean;
  embedded?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const [day, setDay] = useState("");
  const { dirty, valid, anchor, phases, code } = model;
  const lookup = day || anchor;
  const week = valid && lookup >= anchor ? cycleWeek(anchor, lookup, phases) : null;
  const heading = t("planner.step.cycle");
  if (embedded && !valid) return null;
  if (empty || !valid)
    return (
      <PanelHeader
        variant="page"
        title={heading}
        actions={actions}
        description={empty ? undefined : t("copy.arrangeTheRepeatingSequenceAndChooseThe")}
      />
    );
  const start = week ? monday(lookup) : anchor;
  const offsetWeeks = Math.round((Date.parse(start) - Date.parse(anchor)) / 604800000);
  const dates = cyclePreview(anchor, phases, 4, offsetWeeks);
  const length = phases.reduce((sum, item) => sum + item.duration, 0);
  const codes = phases.map((item) => code(item.weekId));
  const title =
    new Set(codes).size === 1
      ? t("cycle.single", { code: codes[0] ?? "" })
      : length === 2
        ? t("cycle.alternate", { first: codes[0] ?? "", second: codes[1] ?? "" })
        : phases
            .map((item) =>
              item.duration === 1
                ? code(item.weekId)
                : t("cycle.repeatCode", { code: code(item.weekId), count: item.duration }),
            )
            .join(" → ");
  return (
    <section className="ui-stack" data-compact>
      <PanelHeader
        variant={embedded ? "section" : "page"}
        title={embedded ? title : heading}
        actions={dirty ? <Badge kind="status">{t("cycle.draft")}</Badge> : actions}
        description={[
          embedded
            ? t("cycle.from", { date: dateLabel(anchor) })
            : t("cycle.summary", { pattern: title, date: dateLabel(anchor) }),
          ...(length > 2 ? [t("cycle.duration", { count: length })] : []),
        ].join(". ")}
      />
      <div className="cycle-preview">
        <div className="cycle-lookup ui-filter-surface">
          <DayNavigator value={lookup} selection="week" onChange={setDay} />
          {week ? (
            <ol aria-label={t("cycle.byDate")}>
              {dates.map((item, index) => (
                <li key={item.date} aria-current={index === 0 ? "true" : undefined}>
                  <strong>{t("loads.week", { code: code(item.weekId ?? "") })}</strong>
                  <time dateTime={item.date}>{dateLabel(item.date)}</time>
                </li>
              ))}
            </ol>
          ) : (
            <SupportingText>{t("cycle.before")}</SupportingText>
          )}
          <span className="sr-only" role="status">
            {week ? t("loads.week", { code: code(week) }) : t("cycle.before")}
          </span>
        </div>
      </div>
      {week && <SupportingText className="ui-page-inset">{t("cycle.previewHint")}</SupportingText>}
    </section>
  );
}
