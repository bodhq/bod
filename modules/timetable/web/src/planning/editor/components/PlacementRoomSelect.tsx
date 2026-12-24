import type { Row } from "@bod/core";
import type { PlanningContext } from "../validation";

import { ErrorState, Input, Select, useTranslation } from "@bod/core";

import { usePlacementRooms } from "../hooks/usePlacementRooms";

// pro ucebnu konkretniho terminu, zachovej moznost bez mistnosti.
export function PlacementRoomSelect({
  entry,
  entries,
  assignments,
  context,
  available,
  disabled,
  label,
  onChange,
}: {
  entry: Row;
  entries: Row[];
  assignments: Row[];
  context: PlanningContext;
  available: boolean;
  disabled: boolean;
  label?: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const { options, query, requested } = usePlacementRooms(entry, entries, assignments, context);
  return available || context.versionId ? (
    <div className="ui-stack" data-compact="true">
      <Select
        searchable
        label={label ?? t("studio.room")}
        description={
          requested && (query.isError || (query.isSuccess && !query.data.length))
            ? undefined
            : t(
                requested
                  ? query.isPending
                    ? "placement.loadingSuitableRooms"
                    : "placement.serverRoomHint"
                  : "placement.roomOrderHint",
              )
        }
        value={String(entry.room_id ?? "")}
        disabled={disabled || (requested && (query.isPending || query.isError))}
        onValueChange={onChange}
      >
        <option value="">{t("studio.noRoom")}</option>
        {options.map((option) => (
          <option
            data-category={t(option.blocked ? "placement.roomIssues" : "placement.roomClear")}
            key={option.id}
            value={option.id}
          >
            {option.label}
          </option>
        ))}
      </Select>
      {requested && query.error && (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      )}
      {requested && query.isSuccess && !query.data.length && (
        <p role="status">{t("placement.noSuitableRooms")}</p>
      )}
    </div>
  ) : (
    <Input
      label={label ?? t("studio.room")}
      description={t("placement.roomUnavailable")}
      value={String(entry.room_id ?? "")}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
