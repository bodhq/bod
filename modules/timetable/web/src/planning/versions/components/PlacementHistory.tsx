import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Button,
  ChoiceGroup,
  DateText,
  Dialog,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";

import { usePlacementHistory } from "../hooks/usePlacementHistory";

export function PlacementHistory({
  model,
  onClose,
  embedded = false,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const { query, rows, scope, setScope, undo, refresh } = usePlacementHistory(model);
  const title = t("commands.history");
  const description = t(scope === "own" ? "commands.undoOwn" : "commands.variantHistoryHint");
  const content = (
    <div className="ui-stack">
      <ChoiceGroup
        variant="filter"
        label={t("commands.author")}
        value={scope}
        onChange={(value) => setScope(value === "own" ? "own" : "variant")}
        disabled={undo.isPending}
        options={[
          { value: "variant", label: t("commands.allAuthors") },
          { value: "own", label: t("commands.ownEdits") },
        ]}
      />
      {undo.isError && (
        <ErrorState
          error={undo.error}
          onRetry={async () => {
            await refresh();
            undo.reset();
          }}
        />
      )}
      {query.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !rows.length ? (
        <EmptyState title={t(scope === "own" ? "commands.historyEmpty" : "commands.noEdits")} />
      ) : (
        <>
          <ul className="ui-plain-list">
            {rows.map(({ row, date, changes, cycle, items, requestUndo }) => (
              <RecordRow
                key={row.id}
                title={t(
                  row.status === "applied"
                    ? "commands.applied"
                    : row.status === "undone"
                      ? "commands.undone"
                      : "commands.savedPreview",
                )}
                metadata={
                  <>
                    <DateText value={date} includeTime />
                    <ValueText>{row.actor_name}</ValueText>
                    {cycle && <ValueText>{cycle}</ValueText>}
                  </>
                }
                actions={
                  requestUndo && (
                    <Button variant="secondary" disabled={undo.isPending} onClick={requestUndo}>
                      {t("commands.undo")}
                    </Button>
                  )
                }
              >
                <p>{changes}</p>
                {items.length === 1 ? (
                  <p>{items[0]?.label}</p>
                ) : (
                  items.length > 1 && (
                    <details>
                      <DisclosureSummary>
                        {t("commands.affectedAssignments", { count: items.length })}
                      </DisclosureSummary>
                      <ul>
                        {items.map((item) => (
                          <li key={item.id}>{item.label}</li>
                        ))}
                      </ul>
                    </details>
                  )
                )}
              </RecordRow>
            ))}
          </ul>
          <LoadMore {...query.continuation} />
        </>
      )}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader title={title} description={description} />
      {content}
    </Panel>
  ) : (
    <Dialog
      open
      title={title}
      description={description}
      onClose={onClose}
      busy={undo.isPending}
      showCancel
    >
      {content}
    </Dialog>
  );
}
