import type { useSnapshotComparison } from "../hooks/useSnapshotComparison";

import {
  Button,
  ChoiceGroup,
  ContentColumns,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  PanelHeader,
  Select,
  schoolTimeZone,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";

export function SnapshotSelection({
  model: m,
  versionId,
}: {
  model: ReturnType<typeof useSnapshotComparison>;
  versionId: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const can = usePermissions();
  const timestamp = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: schoolTimeZone(),
  });
  const versions = [
    { value: versionId, label: t("snapshots.same"), category: undefined },
    ...(m.versions.data ?? [])
      .filter((row) => row.id !== versionId)
      .map((row) => {
        const state = t(
          row.status === "draft"
            ? "planner.draftStatus"
            : row.status === "published"
              ? "planner.publishedStatus"
              : "planner.closedStatus",
        );
        return {
          value: String(row.id),
          category: state,
          label: t("planner.namedState", { name: String(row.name), state }),
        };
      }),
  ];
  const same = versionId === m.selected;
  const single = same && (m.a.data?.length ?? 0) < 2;
  const capture = (side: "before" | "after") => {
    const overview = side === "before" ? m.aOverview : m.bOverview;
    if (side === "before" ? m.currentBefore : m.currentAfter)
      return <ValueText>{t("snapshots.sameRevision")}</ValueText>;
    return (
      can("timetable.edit") && (
        <Button
          variant="secondary"
          isLoading={m.capture.isPending && m.capture.variables.side === side}
          disabled={!overview.data || m.capture.isPending}
          onClick={() =>
            m.capture.mutate({
              id: side === "before" ? versionId : m.selected,
              revision: overview.data?.revision ?? "",
              side,
            })
          }
        >
          {t("snapshots.capture")}
        </Button>
      )
    );
  };
  return (
    <>
      {m.versions.isError ? (
        <ErrorState error={m.versions.error} onRetry={m.versions.refetch} />
      ) : m.versions.isPending ? (
        <LoadingState>{t("compare.loading")}</LoadingState>
      ) : versions.length > 4 ? (
        <Select
          searchable
          label={t("compare.after")}
          value={m.selected}
          onValueChange={m.setTarget}
          disabled={m.capture.isPending}
        >
          {versions.map((row) => (
            <option data-category={row.category} key={row.value} value={row.value}>
              {row.label}
            </option>
          ))}
        </Select>
      ) : versions.length > 1 ? (
        <ChoiceGroup
          label={t("compare.after")}
          showLabel
          value={m.selected}
          onChange={m.setTarget}
          options={versions}
          disabled={m.capture.isPending}
        />
      ) : null}
      {same && (
        <PanelHeader
          title={m.aOverview.data?.version.name ?? t("snapshots.same")}
          description={
            single && m.a.data?.[0]
              ? t("snapshots.saved", { date: timestamp.format(new Date(m.a.data[0].created_at)) })
              : undefined
          }
          actions={capture(m.a.data?.length ? "after" : "before")}
        />
      )}
      {single ? (
        m.a.isPending ? (
          <LoadingState>{t("compare.loading")}</LoadingState>
        ) : m.a.isError ? (
          <ErrorState error={m.a.error} onRetry={m.a.refetch} />
        ) : (
          <p role="status">
            {t(
              m.currentBefore
                ? "snapshots.nextEdit"
                : m.a.data.length
                  ? "snapshots.needSecond"
                  : "snapshots.empty",
            )}
          </p>
        )
      ) : (
        <ContentColumns layout="paired">
          {(
            [
              {
                side: "before",
                query: m.a,
                overview: m.aOverview,
                selected: m.before,
                set: m.setBefore,
                label: t(same ? "snapshots.before" : "compare.before"),
              },
              {
                side: "after",
                query: m.b,
                overview: m.bOverview,
                selected: m.after,
                set: m.setAfter,
                label: t(same ? "snapshots.after" : "compare.after"),
              },
            ] as const
          ).map((side) => (
            <section key={side.side} className="ui-stack" data-compact>
              {(!same || !side.query.data || side.query.data.length < 2) && (
                <PanelHeader
                  title={!same && side.overview.data ? side.overview.data.version.name : side.label}
                  description={!same && side.query.data?.length === 1 ? side.label : undefined}
                />
              )}
              {side.query.isPending ? (
                <LoadingState>{t("compare.loading")}</LoadingState>
              ) : side.query.isError ? (
                <ErrorState error={side.query.error} onRetry={side.query.refetch} />
              ) : (
                <>
                  {side.query.data.length === 1 && side.query.data[0]?.id === side.selected ? (
                    <ValueText>
                      {t("snapshots.saved", {
                        date: timestamp.format(new Date(side.query.data[0].created_at)),
                      })}
                    </ValueText>
                  ) : side.query.data.length ? (
                    <Select
                      label={
                        side.overview.data &&
                        side.query.data.some(
                          (row) =>
                            row.id === side.selected &&
                            row.revision === side.overview.data?.revision,
                        )
                          ? t("snapshots.current", { label: side.label })
                          : side.label
                      }
                      value={side.selected}
                      onValueChange={side.set}
                      disabled={m.capture.isPending}
                    >
                      {side.query.data.map((row) => (
                        <option key={row.id} value={row.id}>
                          {timestamp.format(new Date(row.created_at))}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <p>{t("snapshots.empty")}</p>
                  )}
                  {(!same || side.side === "before") && <LoadMore {...side.query.continuation} />}
                </>
              )}
              {!same && <div className="page-actions">{capture(side.side)}</div>}
              {side.overview.isError && (
                <ErrorState error={side.overview.error} onRetry={side.overview.refetch} />
              )}
            </section>
          ))}
        </ContentColumns>
      )}
      {same && m.before && m.after && (
        <div className="page-actions">
          <NavigationButton
            size="default"
            disabled={m.capture.isPending}
            onClick={() => m.setBefore(m.after)}
          >
            {t("snapshots.reverse")}
          </NavigationButton>
          {m.reversed && <ValueText tone="warning">{t("snapshots.earlier")}</ValueText>}
        </div>
      )}
      {single && m.aOverview.isError && (
        <ErrorState error={m.aOverview.error} onRetry={m.aOverview.refetch} />
      )}
      {m.capture.isError && <ErrorState error={m.capture.error} />}
    </>
  );
}
