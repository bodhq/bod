import type { useReviewQueue } from "../hooks/useReviewQueue";

import {
  Button,
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  ProgressMeter,
  RecordRow,
  Stack,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { ArrowRight } from "lucide-react";

export function AssignmentProgressView({
  queue,
  onOpen,
}: {
  queue: ReturnType<typeof useReviewQueue>;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation("assignments");
  const { query, state, next, students, submitted, total } = queue;
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error)
    return (
      <Panel>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  return (
    <Panel stack>
      <PanelHeader title={t("workflow.summary", { submitted, expected: total })} />
      {total > 0 && (
        <div className="assignment-summary">
          <strong>
            {new Intl.NumberFormat(undefined, { style: "percent" }).format(submitted / total)}
          </strong>
          <ProgressMeter label={t("workflow.progress")} value={submitted} max={total} />
          {queue.pending > 0 && <span>{t("board.pendingReview", { count: queue.pending })}</span>}
        </div>
      )}
      <PanelToolbar
        actions={
          next && (
            <Button onClick={() => onOpen(next)}>
              {t("board.reviewNext")}
              <ArrowRight aria-hidden="true" />
            </Button>
          )
        }
      >
        <Input
          type="search"
          fieldWidth="standard"
          aria-label={t("workflow.findStudent")}
          placeholder={t("workflow.findStudent")}
          value={queue.search}
          onChange={(event) =>
            queue.setSearch(event.target.value, { progressPage: "" }, { replace: true })
          }
        />
        <ChoiceGroup
          variant="filter"
          stretch={false}
          label={t("workflow.filter")}
          value={state}
          onChange={(value) => queue.setState(value, { progressPage: "" })}
          options={queue.states.map((value) => ({
            value,
            label: t("board.progressCount", {
              label: t(`workflow.state.${value}`),
              count: queue.count(value),
            }),
          }))}
        />
      </PanelToolbar>

      {!students.length ? (
        <EmptyState
          title={t("workflow.noStudents")}
          action={
            (state !== "all" || queue.search) && (
              <NavigationButton
                size="default"
                onClick={() => queue.setState("all", { progressPage: "", progressSearch: "" })}
              >
                {t("workflow.state.all")}
              </NavigationButton>
            )
          }
        />
      ) : (
        <Stack>
          {queue.states.slice(1).map((group) => {
            const entries = students.filter((row) => row.state === group);
            if (!entries.length) return null;
            return (
              <section key={group} className="ui-stack" data-compact="true">
                <h3 className="ui-eyebrow">{t(`workflow.state.${group}`)}</h3>
                <ul className={group === "missing" ? "assignment-roster" : "ui-plain-list"}>
                  {entries.map((row) => {
                    const id = row.submission_id;
                    const title = row.student_name ?? t("workflow.unknownStudent");
                    if (!id) return <li key={row.student_id}>{title}</li>;
                    return (
                      <RecordRow
                        key={row.student_id}
                        title={title}
                        open={{
                          label: t(
                            row.next_action === "review_submission" ? "board.review" : "open",
                          ),
                          onClick: () => onOpen(id),
                        }}
                      >
                        <ValueGroup>
                          {row.submitted_at && <DateText value={row.submitted_at} includeTime />}
                          {row.attempt && row.attempt > 1 ? (
                            <ValueText>{t("attempt", { number: row.attempt })}</ValueText>
                          ) : null}
                          {row.late && <ValueText>{t("late")}</ValueText>}
                          {row.next_action === "closed" && (
                            <ValueText>{t("workflow.next.closed")}</ValueText>
                          )}
                        </ValueGroup>
                      </RecordRow>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </Stack>
      )}
      <MoreRows
        offset={queue.offset}
        pageSize={queue.pageSize}
        total={queue.matched}
        onChange={(value) => queue.setPage(String(value / queue.pageSize), {}, { replace: true })}
      />
    </Panel>
  );
}
