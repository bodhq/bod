import type { ReservationRead, ReservationSeriesRead, ResourceRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  EmptyState,
  ModuleLayout,
  NoResults,
  Panel,
  PanelHeader,
  queryContent,
  Stack,
  schoolDay,
  textMatcher,
  toast,
  usePageCommands,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { DoorOpen, Package } from "lucide-react";
import { useRef, useState } from "react";

import { bookingQueries } from "../../booking/api";
import { BookingEditor } from "../../booking/components/BookingEditor";
import { ResourceForm } from "../../booking/components/ReservationForms";
import { ReservationSchedule } from "../../schedule/views/ReservationSchedule";
import { SeriesView } from "../../schedule/views/SeriesView";
import { PendingResource } from "../components/PendingResource";
import { ReservationNavigation } from "../components/ReservationNavigation";
import { ResourceCatalogHeader } from "../components/ResourceCatalogHeader";

export function ReservationsView() {
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("reservations");
  const can = usePermissions();
  const [bookDay, setBookDay] = useState("");
  const resources = useQuery(bookingQueries.resources());
  const [query] = useQueryValue("resourceSearch");
  const [kind, setKind] = useQueryValue("kind", "all");
  const matchesText = textMatcher(query);
  const filtered = (rows: ResourceRead[]) =>
    rows
      .filter((row) => (kind === "all" || row.kind === kind) && matchesText(row.name))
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
          <ReservationNavigation
            view={view}
            listTitle={listTitle}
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
        <Stack>
          <ResourceCatalogHeader
            searchRef={searchRef}
            onCreate={() => setCreate(true)}
            byTime={() => byTime()}
            showFilters={resources.isPending || !!resources.data?.length}
          />
          <AsyncList
            state={queryContent(resources, filtered)}
            onRetry={() => resources.refetch()}
            label={t("resources")}
            empty={
              resources.data?.length ? (
                <NoResults
                  searchRef={searchRef}
                  title={t("noMatchingResources")}
                  onClear={() => setKind("all", { resourceSearch: "" })}
                  clearLabel={t("showAllResources")}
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
                <PendingResource />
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
                      <Badge kind="status" tone="warning">
                        {t("disabledResource")}
                      </Badge>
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
        </Stack>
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
