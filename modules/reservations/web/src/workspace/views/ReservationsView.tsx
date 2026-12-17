import type { ReservationRead, ReservationSeriesRead, ResourceRead } from "@bod/api-client";

import {
  AsyncList,
  Button,
  ChoiceGroup,
  EmptyState,
  Input,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  schoolDay,
  searchText,
  toast,
  usePageCommands,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, CalendarRange, DoorOpen, Package } from "lucide-react";
import { useState } from "react";

import { bookingQueries } from "../../booking/api";
import { BookingEditor } from "../../booking/components/BookingEditor";
import { ResourceForm } from "../../booking/components/ReservationForms";
import { ReservationSchedule } from "../../schedule/views/ReservationSchedule";
import { SeriesView } from "../../schedule/views/SeriesView";
export function ReservationsView() {
  const { t } = useTranslation("reservations");
  const can = usePermissions();
  const [bookDay, setBookDay] = useState("");
  const resources = useQuery(bookingQueries.resources());
  const [query, setQuery] = useQueryValue("resourceSearch");
  const [kind, setKind] = useQueryValue("kind", "all");
  const needle = searchText(query);
  const filtered = (rows: ResourceRead[]) =>
    rows
      .filter(
        (row) =>
          (kind === "all" || row.kind === kind) &&
          (!needle || searchText(row.name).includes(needle)),
      )
      .sort(
        (a, b) =>
          Number(b.is_active) - Number(a.is_active) ||
          a.name.localeCompare(b.name, undefined, { numeric: true }),
      );

  const [view, setView] = useQueryValue("bookingView", "resources");
  const [booking, setBooking] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [editing, setEditing] = useState<ReservationRead | null>(null);
  const [editingResource, setEditingResource] = useState<ResourceRead | null>(null);
  const canBook = can("reservations.use");
  const overview = !editing && !editingResource && !create && booking === null;
  const byTime = (date = "") => {
    setBookDay(date);
    setBooking("");
  };
  const mine = view === "mine";
  const listTitle = t(can("reservations.manage") ? "allReservations" : "myReservations");
  usePageCommands(
    overview && canBook
      ? [{ id: "find-time", title: t("findTime"), run: () => byTime() }]
      : undefined,
  );
  const revealBooking = (result: unknown) => {
    const saved = result as ReservationRead | ReservationSeriesRead;
    setEditing(null);
    setBooking(null);
    setBookDay("");
    if ("reservations" in saved) {
      setView("series", { series: saved.id, occurrence: "" });
      return;
    }
    const date = schoolDay(saved.starts_at);
    setView("mine", { bookingRange: "month", bookingMonth: date, bookingDay: date });
  };
  return (
    <ModuleLayout
      title={t("pageTitle")}
      contentKey={
        editing?.id ?? editingResource?.id ?? (create ? "new" : booking !== null ? "booking" : view)
      }
      navigation={
        overview && (
          <ViewSwitcher
            label={t("pageTitle")}
            items={[
              { id: "resources", title: t("chooseResource"), icon: Package },
              { id: "mine", title: listTitle, icon: CalendarCheck },
              { id: "series", title: t("booking.series"), icon: CalendarRange },
            ]}
            value={view === "series" ? "series" : mine ? "mine" : "resources"}
            onChange={(next) => setView(next, { series: "", occurrence: "" })}
          />
        )
      }
    >
      {editing ? (
        <BookingEditor
          key={editing.id}
          reservation={editing}
          onSaved={revealBooking}
          onClose={() => setEditing(null)}
        />
      ) : editingResource ? (
        <ResourceForm resource={editingResource} onClose={() => setEditingResource(null)} />
      ) : create ? (
        <ResourceForm onClose={() => setCreate(false)} />
      ) : booking !== null && canBook ? (
        <BookingEditor
          initialResource={booking}
          initialDay={bookDay}
          weekly={view === "series"}
          onClose={() => {
            setBooking(null);
            setBookDay("");
          }}
          onSaved={(result) => {
            toast.success(t("booking.booked"));
            revealBooking(result);
          }}
        />
      ) : view === "series" ? (
        <SeriesView
          book={() => byTime()}
          roomIds={
            new Set(resources.data?.filter((item) => item.kind === "room").map((item) => item.id))
          }
        />
      ) : !mine ? (
        <div className="ui-stack">
          <Panel className="ui-stack">
            <PanelHeader
              title={t("chooseResource")}
              description={canBook ? t("resourceHint") : undefined}
              actions={
                <>
                  {can("reservations.manage") && (
                    <Button variant="secondary" onClick={() => setCreate(true)}>
                      {t("newResource")}
                    </Button>
                  )}
                  {canBook && <Button onClick={() => byTime()}>{t("findTime")}</Button>}
                </>
              }
            />
            {!!resources.data?.length && (
              <PanelToolbar>
                <Input
                  type="search"
                  fieldWidth="standard"
                  label={t("resourceSearch")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value, {}, { replace: true })}
                />
                <ChoiceGroup
                  label={t("kind")}
                  value={kind}
                  onChange={setKind}
                  variant="filter"
                  stretch={false}
                  options={["all", "room", "equipment"].map((item) => ({
                    value: item,
                    label: t(
                      item === "room"
                        ? "room"
                        : item === "equipment"
                          ? "equipment"
                          : "allResources",
                    ),
                  }))}
                />
              </PanelToolbar>
            )}
          </Panel>
          <AsyncList
            state={queryContent(resources, filtered)}
            onRetry={() => resources.refetch()}
            label={t("resources")}
            empty={
              resources.data?.length ? (
                <EmptyState
                  title={t("noMatchingResources")}
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => setKind("all", { resourceSearch: "" })}
                    >
                      {t("allResources")}
                    </Button>
                  }
                />
              ) : (
                <EmptyState title={t("noResources")} />
              )
            }
            getKey={(item) => item.id}
            className="booking-catalog"
          >
            {(item) =>
              item.status === "loading" ? (
                <li>
                  <Panel>
                    <LoadingState layout="detail" />
                  </Panel>
                </li>
              ) : (
                <li>
                  <Panel className="booking-resource">
                    <PanelHeader
                      level="h3"
                      title={item.data.name}
                      eyebrow={t(item.data.kind)}
                      icon={
                        item.data.kind === "room" ? <DoorOpen size={19} /> : <Package size={19} />
                      }
                    />
                    {item.data.kind === "equipment" && (
                      <p>{t("units", { count: item.data.capacity })}</p>
                    )}
                    {!item.data.is_active && (
                      <ValueText tone="warning">{t("disabledResource")}</ValueText>
                    )}
                    <div className="page-actions">
                      {can("reservations.manage") && (
                        <Button variant="secondary" onClick={() => setEditingResource(item.data)}>
                          {t("booking.editResource")}
                        </Button>
                      )}
                      {canBook && item.data.is_active && (
                        <Button variant="secondary" onClick={() => setBooking(item.data.id)}>
                          {t("newReservation")}
                        </Button>
                      )}
                    </div>
                  </Panel>
                </li>
              )
            }
          </AsyncList>
        </div>
      ) : (
        <ReservationSchedule
          title={listTitle}
          resources={resources.data ?? []}
          book={byTime}
          setEditing={setEditing}
        />
      )}
    </ModuleLayout>
  );
}
