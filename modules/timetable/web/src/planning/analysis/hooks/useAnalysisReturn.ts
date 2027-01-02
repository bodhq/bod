import type { TimetableMetric } from "@bod/api-client/types.gen";
import type { AnalysisPosition, useTimetableAnalysis } from "./useTimetableAnalysis";

import { hashKey } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";

type Analysis = ReturnType<typeof useTimetableAnalysis>;

export function metricIdentity(metric: TimetableMetric) {
  return hashKey([
    metric.code,
    metric.parameters,
    metric.sources?.map((source) => [
      source.cycle_week_id,
      source.teaching_assignment_ids,
      source.subject_id,
    ]),
  ]);
}

export function useAnalysisReturn(position: AnalysisPosition | undefined, model: Analysis) {
  // cil ulozeny az pri odchodu z dialogu pouzijeme jen pri dalsim otevreni
  const [initial] = useState(position?.target);
  const target = position && initial;
  const ref = useRef<HTMLButtonElement>(null);
  const handled = useRef(false);
  const [missing, setMissing] = useState(false);
  const { data, continuation, isFetching } =
    target?.kind === "finding" ? model.findings : model.analysis;
  const metric =
    target?.kind === "metric"
      ? model.analysis.data?.metrics.find((row) => metricIdentity(row) === target.key)
      : undefined;
  useLayoutEffect(() => {
    if (
      !target ||
      handled.current ||
      !data ||
      isFetching ||
      continuation.pending ||
      continuation.failed
    )
      return;
    handled.current = true;
    const button = ref.current;
    if (!button) {
      setMissing(true);
      return;
    }
    // pri pozdejsim dokonceni dotazu neprebirame zamereni jiz zvoleneho ovladace
    const dialog = button.closest("dialog");
    if (!dialog?.open || document.activeElement?.id !== dialog.getAttribute("aria-labelledby"))
      return;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "center", behavior: "instant" });
  }, [target, data, isFetching, continuation.pending, continuation.failed]);
  return {
    finding: target?.kind === "finding" ? { finding: target.key, ref } : undefined,
    source: target?.kind === "metric" ? { entryId: target.entryId, ref } : undefined,
    metric,
    missing: !!target && missing,
  };
}
