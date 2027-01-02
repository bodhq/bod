import {
  type AccountChoice,
  addDays,
  schoolInstant,
  today,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useState } from "react";

import { useTeachingResources } from "../../substitution/hooks/useTeachingResources";
import { useReadGrantActions } from "../api";

function instant(value: string) {
  try {
    return schoolInstant(value);
  } catch {
    return "";
  }
}

export function useGrantForm() {
  const { t } = useTranslation("timetable");
  const command = useReadGrantActions();
  const refresh = useWorkspaceRefresh();
  const [recipient, choose] = useState<AccountChoice>();
  const [group, select] = useState("");
  const [dates, setDates] = useState(() => ({ from: today(), to: today() }));
  const [period, setPeriod] = useState({ from: "", to: "" });
  const { years, resources } = useTeachingResources(dates.from, {
    enabled: !!recipient && !!dates.from,
  });
  const year = years.data?.find((row) => row.starts_on <= dates.from && dates.from < row.ends_on);
  const validDates = !!year && dates.from <= dates.to && dates.to < year.ends_on;
  const groups =
    resources.isSuccess && resources.data.school_year.id === year?.id ? resources.data.groups : [];
  const selected = groups.find((row) => row.id === group);
  const start = instant(period.from);
  const end = instant(period.to);
  const expired = () => Date.parse(end) <= Date.now();
  // stejna delka jako timedelta(days=366) pri zapisu povereni
  const maxDuration = 366 * 24 * 60 * 60 * 1000;
  const validPeriod =
    !!start &&
    !!end &&
    start < end &&
    !expired() &&
    Date.parse(end) - Date.parse(start) <= maxDuration;
  const ready = !!recipient && !!selected && years.isSuccess && validDates && validPeriod;
  return {
    recipient,
    choose,
    group: selected?.id ?? "",
    select,
    year,
    years,
    resources,
    groups,
    dates,
    setDates(value: typeof dates) {
      if (!year || value.from < year.starts_on || value.from >= year.ends_on) select("");
      setDates(value);
    },
    period,
    setPeriod,
    validDates,
    validPeriod,
    ready,
    values: { recipient: recipient?.id, group, dates, period },
    async save() {
      if (!ready || !recipient || !selected || expired())
        throw new Error(t("access.invalidInterval"));
      await command.create({
        user_id: recipient.id,
        group_id: selected.id,
        valid_from: dates.from,
        valid_to: addDays(dates.to, 1),
        starts_at: start,
        ends_at: end,
      });
    },
    refresh,
  };
}
