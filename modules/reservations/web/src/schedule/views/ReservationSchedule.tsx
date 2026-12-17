import type { ReservationRead, ResourceRead } from "@bod/api-client";

import {
  AgendaMonth,
  AsyncList,
  AttachmentButton,
  addDays,
  Button,
  ChoiceGroup,
  DateText,
  dateLabel,
  daysInPeriod,
  EmptyState,
  ErrorState,
  isSchoolDate,
  monthRange,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  RowActions,
  schoolDay,
  schoolInstant,
  timeLabel,
  useAuthUser,
  useConfirm,
  usePermissions,
  useQueryValue,
  useSchoolDay,
  useTranslation,
  ValueText,
} from "@bod/core";

import { useMonthReservations, useReservationActions, useReservations } from "../api";

export function ReservationSchedule({
  title,
  resources,
  book,
  setEditing,
}: {
  title: string;
  resources: ResourceRead[];
  book: (date: string) => void;
  setEditing: (row: ReservationRead) => void;
}) {
  const { t } = useTranslation("reservations");
  const can = usePermissions();
  const { t: coreT } = useTranslation();
  const { day } = useSchoolDay();
  const [mode, setMode] = useQueryValue("bookingRange", "month");
  const [, setView] = useQueryValue("bookingView");
  const monthly = mode !== "all";
  const [requested, setDate] = useQueryValue("bookingDay");
  const [month, selectMonth] = useQueryValue("bookingMonth");
  const range = monthRange(isSchoolDate(month) ? month : isSchoolDate(requested) ? requested : day);
  const selected =
    monthly && isSchoolDate(requested) && requested >= range.from && requested <= range.to
      ? requested
      : "";
  const list = useReservations(!monthly);
  const current = useMonthReservations(
    schoolInstant(`${range.from}T00:00`),
    schoolInstant(`${addDays(range.to, 1)}T00:00`),
    monthly,
  );
  const source = monthly ? current : list;
  const dates = (item: ReservationRead) => daysInPeriod(item.starts_at, item.ends_at, range);
  const select = (date: string) =>
    setDate(date, { bookingMonth: date ? monthRange(date).from : range.from });
  const actions = useReservationActions();
  const user = useAuthUser();
  const confirm = useConfirm();
  const agenda = (
    <AsyncList
      state={queryContent(source, (rows) =>
        selected ? rows.filter((row) => dates(row).includes(selected)) : rows,
      )}
      onRetry={() => source.refetch()}
      label={title}
      empty={
        <EmptyState
          title={t(
            monthly ? "nothingScheduled" : can("reservations.manage") ? "empty" : "noBookings",
          )}
        />
      }
      getKey={(row) => row.id}
      className="ui-plain-list"
    >
      {(item) => {
        if (item.status === "loading") return <RecordRow pending />;
        const row = item.data;
        const name =
          row.resource_name ??
          resources.find((resource) => resource.id === row.resource_id)?.name ??
          t("resource");
        const editable = row.reserved_by === user?.id || can("reservations.manage");
        const same = schoolDay(row.starts_at) === schoolDay(row.ends_at);
        return (
          <RecordRow
            title={row.purpose}
            actions={
              <>
                <AttachmentButton
                  sourceType="resource_reservations"
                  iconOnly
                  label={coreT("copy.labelValue", {
                    label: coreT("media.attachments"),
                    value: row.purpose,
                  })}
                  sourceLabel={name}
                  sourceId={row.id}
                  editable={editable}
                />
                {row.series_id && editable ? (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setView("series", {
                        series: row.series_id ?? "",
                        occurrence: row.status === "active" ? row.id : "",
                      })
                    }
                  >
                    {t(row.status === "active" ? "booking.editOccurrence" : "booking.openSeries")}
                  </Button>
                ) : (
                  row.status === "active" &&
                  editable && (
                    <RowActions
                      label={row.purpose}
                      primary={{ label: t("edit"), onClick: () => setEditing(row) }}
                      actions={[
                        {
                          label: t("cancelRecord"),
                          tone: "danger",
                          disabled: actions.isPending,
                          onClick: () =>
                            confirm({
                              title: t("cancelRecord"),
                              description: t("cancelHint", {
                                purpose: row.purpose,
                                resource: name,
                                date: dateLabel(row.starts_at, true),
                              }),
                              confirmLabel: t("cancelRecord"),
                              destructive: true,
                              onConfirm: () =>
                                actions.cancel(row.id, { expected_revision: row.revision }),
                            }),
                        },
                      ]}
                    />
                  )
                )}
              </>
            }
          >
            <div className="booking-facts">
              <strong>{name}</strong>
              {row.quantity > 1 && <span>{t("units", { count: row.quantity })}</span>}
              {can("reservations.manage") && row.reserved_by_name && (
                <span>{row.reserved_by_name}</span>
              )}
            </div>
            <p>
              <DateText value={row.starts_at} includeTime />
              {" – "}
              {same ? timeLabel(row.ends_at) : <DateText value={row.ends_at} includeTime />}
            </p>
            {row.status === "cancelled" ? (
              <ValueText tone="warning">{t("cancelled")}</ValueText>
            ) : (
              !row.availability_verified && <ValueText tone="warning">{t("unverified")}</ValueText>
            )}
          </RecordRow>
        );
      }}
    </AsyncList>
  );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={title}
        actions={
          can("reservations.use") && (
            <Button onClick={() => book(selected)}>{t("newReservation")}</Button>
          )
        }
      />
      <ChoiceGroup
        variant="filter"
        stretch={false}
        label={t("period")}
        value={monthly ? "month" : "all"}
        onChange={(value) => {
          list.setOffset(0);
          setMode(value);
        }}
        options={[
          { value: "month", label: t("calendar") },
          { value: "all", label: t("fullList") },
        ]}
      />
      {actions.isError && <ErrorState error={actions.error} />}
      {monthly ? (
        <AgendaMonth
          month={range.from}
          day={selected}
          entries={(current.data ?? []).flatMap(dates)}
          onMonth={(date) => selectMonth(date, { bookingDay: "" })}
          onDay={select}
        >
          {agenda}
        </AgendaMonth>
      ) : (
        <>
          {agenda}
          <Pagination
            offset={list.offset}
            count={list.data?.length ?? 0}
            pending={list.isFetching}
            onChange={list.setOffset}
          />
        </>
      )}
    </Panel>
  );
}
