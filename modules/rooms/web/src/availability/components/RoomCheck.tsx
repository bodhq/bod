import type { Row } from "@bod/core";

import {
  Badge,
  Button,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { roomReason } from "../../i18n/availability";
import { type RoomSearch, useRoomAvailability } from "../api";
import { currentPeriod, type Period, RoomPeriod, roomInterval, useRoomBooking } from "./RoomPeriod";

function roomScope(period: Period, code: string) {
  const interval = roomInterval(period);
  return interval && { ...interval, q: code, available_only: false };
}

type Props = { room: Row; initialPeriod?: Period };

export function RoomCheck({ room, initialPeriod }: Props) {
  const key = JSON.stringify([
    room.id,
    room.code,
    room.is_active,
    initialPeriod?.starts,
    initialPeriod?.ends,
  ]);
  return <RoomCheckForm key={key} room={room} initialPeriod={initialPeriod} />;
}

function RoomCheckForm({ room, initialPeriod }: Props) {
  const { t } = useTranslation("rooms");
  const Booking = useRoomBooking();
  const [period, setPeriod] = useState(() => initialPeriod ?? currentPeriod());
  const [scope, setScope] = useState<RoomSearch | null>(() => {
    if (!initialPeriod || room.is_active === false) return null;
    try {
      return roomScope(initialPeriod, String(room.code));
    } catch {
      return null;
    }
  });
  const [error, setError] = useState<unknown>(null);
  const results = useRoomAvailability(scope, true);
  const matches = results.data?.filter((item) => item.id === room.id);
  const match = matches?.length === 1 ? matches[0] : undefined;
  if (room.is_active === false)
    return (
      <Panel>
        <PanelHeader title={t("directory.inactive")} description={t("check.inactive")} />
      </Panel>
    );
  return (
    <Booking
      showUnavailableReason
      interval={scope}
      available={!results.isFetching && !results.isError && match?.status === "available"}
      onSaved={() => void results.refetch()}
    >
      {(reserve) => (
        <Panel stack>
          <PanelHeader title={t("check.title")} />
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              try {
                const next = roomScope(period, String(room.code));
                if (!next) throw new Error(t("finder.invalidPeriod"));
                if (scope?.starts_at === next.starts_at && scope.ends_at === next.ends_at)
                  void results.refetch();
                else setScope(next);
                setError(null);
              } catch (error) {
                setError(error);
              }
            }}
          >
            <RoomPeriod
              value={period}
              onChange={(value) => {
                setPeriod(value);
                setScope(null);
                setError(null);
              }}
            />
            {error != null && <ErrorState error={error} />}
            <div className="page-actions">
              <Button
                variant={scope ? "secondary" : "primary"}
                type="submit"
                isLoading={results.isFetching}
              >
                {t("check.submit")}
              </Button>
            </div>
          </form>
          {scope &&
            (results.isError ? (
              <ErrorState error={results.error} onRetry={results.refetch} />
            ) : results.isFetching ? (
              <LoadingState layout="inline" />
            ) : (
              <div className="ui-stack" role="status">
                <Badge
                  kind="status"
                  tone={
                    match?.status === "available"
                      ? "success"
                      : match?.status === "occupied"
                        ? "danger"
                        : "warning"
                  }
                >
                  {t(`finder.${match?.status ?? "unverified"}`)}
                </Badge>
                {match?.reasons.map((reason) => (
                  <p key={reason}>{t(roomReason(reason))}</p>
                ))}
                {match?.status === "available" && reserve?.(match.id)}
              </div>
            ))}
        </Panel>
      )}
    </Booking>
  );
}
