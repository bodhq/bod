import type { Row } from "@bod/core";
import type { useTimetableStudio } from "./useTimetableStudio";

import { useTranslation } from "@bod/core";
import { useEffect, useState } from "react";

import { placementBlock, placementSwap } from "../placements";
import { placementBatch } from "../validation";
import { usePlacementMessages } from "./usePlacementMessages";

type Selection = {
  revision: string;
  sourceId?: string;
  error?: string;
  count?: number;
};

export function useLessonSwap(model: ReturnType<typeof useTimetableStudio>, enabled: boolean) {
  const { t } = useTranslation("timetable");
  const { issueMessage } = usePlacementMessages();
  const [selection, setSelection] = useState<Selection>();
  const { entries, assignments, slots, writable, placementDraft } = model;
  const revision = model.data.overview?.revision;
  const members = model.planning.rows("teaching_block_members");
  const source = selection?.sourceId
    ? entries.find((item) => item.id === selection.sourceId)
    : undefined;
  const active =
    !!selection &&
    enabled &&
    writable &&
    selection.revision === revision &&
    (!selection.sourceId || !!source);
  const cancel = () => setSelection(undefined);

  useEffect(() => {
    if (!active && selection) setSelection(undefined);
    if (!active || placementDraft) return;
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector('[aria-modal="true"], [aria-expanded="true"][aria-haspopup]')
      )
        setSelection(undefined);
    };
    window.addEventListener("keydown", cancelOnEscape);
    return () => window.removeEventListener("keydown", cancelOnEscape);
  }, [active, placementDraft, selection]);

  const start = (entry?: Row) => {
    if (!enabled || !writable || !revision) return;
    model.clearSelection();
    if (entry) {
      if (placementBlock(entries, assignments, members, entry, slots).locked) {
        setSelection({
          revision,
          error: t(entry.is_locked ? "studio.unlockBeforeEditing" : "placement.blockLocked"),
        });
        return;
      }
    }
    setSelection({ revision, sourceId: entry ? String(entry.id) : undefined });
  };

  const target = (first: Row, second: Row) => {
    const swap = placementSwap(entries, assignments, members, slots, first, second);
    if (!swap.rows) return { problem: t(swap.error) };
    const rows = swap.rows;
    const issue = placementBatch(rows, entries, assignments, model.context).issues[0];
    const assignment = assignments.find((row) => row.id === second.teaching_assignment_id);
    return {
      warning: issue && issueMessage(issue),
      hint: t("swap.preview", {
        lesson: assignment ? model.label(assignment) : t("studio.teaching"),
      }),
      onPlace: () => {
        if (!enabled || !writable || !revision) return;
        setSelection({ revision, sourceId: String(first.id), count: rows.length });
        model.reviewRows(rows, [], revision, entries);
      },
    };
  };

  function choose(entry: Row, prepared?: ReturnType<typeof target>) {
    if (!selection || !active) return;
    if (!source) return start(entry);
    if (source.id === entry.id) return start();
    const action = prepared ?? target(source, entry);
    if (action.problem) setSelection({ ...selection, error: action.problem });
    else action.onPlace?.();
  }

  return {
    active,
    source: active ? source : undefined,
    error: selection?.error,
    count: selection?.count,
    start,
    choose,
    target,
    cancel,
  };
}
