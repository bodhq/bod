import { useState } from "react";

import { readWidgets, type Widget } from "../widgets/catalog";

interface Preferences {
  widgets: Widget[] | null;
  widgetsLast: boolean;
  layout: "columns" | "stack";
  sideFirst: boolean;
  compact: boolean;
  glass: boolean;
  hidden: string[];
  pins: string[];
}

const defaults: Preferences = {
  widgets: null,
  widgetsLast: false,
  layout: "columns",
  sideFirst: false,
  compact: false,
  glass: true,
  hidden: [],
  pins: [],
};

function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === "string"))] : [];
}

function read(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return defaults;
    return {
      widgets: readWidgets(saved.widgets),
      widgetsLast: saved.widgetsLast === true,
      layout: saved.layout === "stack" ? "stack" : "columns",
      sideFirst: saved.sideFirst === true,
      compact: saved.compact === true,
      glass: saved.glass !== false,
      hidden: ids(saved.hidden),
      pins: ids(saved.pins),
    } satisfies Preferences;
  } catch {
    return defaults;
  }
}

// rozlozeni a odkazy patri konkretnimu uctu a roli, obsah agend se neuklada
export function useOverviewPreferences(account?: string, role?: string | null) {
  const key = `bod-overview-v1:${account}:${role ?? ""}`;
  const load = () => ({ key, values: read(key), failed: false });
  const [stored, setStored] = useState(load);
  if (stored.key !== key) setStored(load());
  const values = stored.values;
  function update(patch: Partial<Preferences>) {
    const next = { ...values, ...patch };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setStored({ key, values: next, failed: false });
    } catch {
      setStored({ key, values: next, failed: true });
    }
  }
  function toggle(field: "pins" | "hidden", id: string, selected: boolean) {
    const rest = values[field].filter((value) => value !== id);
    update({ [field]: selected ? [...rest, id] : rest });
  }
  return {
    values,
    update,
    toggle,
    failed: stored.failed,
    reset: () => update(defaults),
    customized: Object.keys(defaults).some((key) => {
      const field = key as keyof Preferences;
      const value = values[field];
      return Array.isArray(value)
        ? value.length > 0 || field === "widgets"
        : value !== defaults[field];
    }),
  };
}
