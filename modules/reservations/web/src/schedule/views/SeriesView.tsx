import type { ReservationSeriesRead } from "@bod/api-client";

import {
  AsyncList,
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  schoolDay,
  timeLabel,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";

import { SeriesChange } from "../../booking/components/SeriesChange";
import { useReservationSeries, useSeriesDetail } from "../api";

export function SeriesView({ book, roomIds }: { book: () => void; roomIds: Set<string> }) {
  const { t } = useTranslation("reservations");
  const canBook = usePermissions()("reservations.use");
  const [id, select] = useQueryValue("series");
  const [occurrence, edit] = useQueryValue("occurrence");
  const list = useReservationSeries(!id);
  const detail = useSeriesDetail(id);
  const back = (
    <NavigationButton size="default" onClick={() => select("", { occurrence: "" })}>
      {t("booking.backToSeries")}
    </NavigationButton>
  );
  if (!id)
    return (
      <Panel className="ui-stack">
        <PanelHeader
          title={t("booking.series")}
          actions={canBook && <Button onClick={book}>{t("booking.createSeries")}</Button>}
        />
        <AsyncList
          state={queryContent(list, (rows) => rows)}
          onRetry={() => list.refetch()}
          label={t("booking.series")}
          empty={<EmptyState title={t("booking.noSeries")} />}
          getKey={(row) => row.id}
          className="ui-plain-list"
        >
          {(item) =>
            item.status === "loading" ? (
              <RecordRow pending />
            ) : (
              <SeriesSummary
                series={item.data}
                open={() => select(item.data.id, { occurrence: "" })}
              />
            )
          }
        </AsyncList>
        <Pagination
          offset={list.offset}
          count={list.data?.length ?? 0}
          pending={list.isFetching}
          onChange={list.setOffset}
        />
      </Panel>
    );
  if (detail.isPending) return <LoadingState layout="list" />;
  if (detail.isError)
    return (
      <Panel className="ui-stack">
        {back}
        <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
      </Panel>
    );
  const series = detail.data;
  const anchor = series.reservations.find(
    (row) => row.id === occurrence && row.status === "active",
  );
  if (anchor && series.can_manage)
    return (
      <SeriesChange
        key={anchor.id}
        room={roomIds.has(series.resource_id)}
        series={series}
        anchor={anchor}
        close={() => edit("")}
      />
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader title={series.resource_name} actions={back} />
      <ul className="ui-plain-list">
        {series.reservations.map((row) => (
          <RecordRow
            key={row.id}
            title={
              <>
                <DateText value={row.starts_at} includeTime />
                {" – "}
                {schoolDay(row.starts_at) === schoolDay(row.ends_at) ? (
                  timeLabel(row.ends_at)
                ) : (
                  <DateText value={row.ends_at} includeTime />
                )}
              </>
            }
            actions={
              row.status === "active" &&
              series.can_manage && (
                <Button variant="secondary" onClick={() => edit(row.id)}>
                  {t("booking.editOccurrence")}
                </Button>
              )
            }
          >
            <span>{row.purpose}</span>
            {row.quantity > 1 && <span>{t("units", { count: row.quantity })}</span>}
            {row.status === "cancelled" ? (
              <ValueText tone="warning">{t("cancelled")}</ValueText>
            ) : (
              !row.availability_verified && <ValueText tone="warning">{t("unverified")}</ValueText>
            )}
          </RecordRow>
        ))}
      </ul>
    </Panel>
  );
}

function SeriesSummary({ series, open }: { series: ReservationSeriesRead; open: () => void }) {
  const { t } = useTranslation("reservations");
  const active = series.reservations.filter((row) => row.status === "active");
  const first = active[0] ?? series.reservations[0];
  return (
    <RecordRow
      title={series.resource_name}
      open={{ label: t("booking.openSeries"), onClick: open }}
    >
      <span>{first?.purpose ?? series.definition.purpose}</span>
      {first && <DateText value={first.starts_at} includeTime />}
      <ValueText tone={active.length ? undefined : "warning"}>
        {active.length ? t("booking.seriesCount", { count: active.length }) : t("cancelled")}
      </ValueText>
    </RecordRow>
  );
}
