import { useState } from "react";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";

export function ParametersField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  useModuleTranslation("core");
  const [rows, setRows] = useState(() =>
    (value && typeof value === "object" ? Object.entries(value) : []).map(([name, item]) => ({
      id: crypto.randomUUID(),
      name,
      value: item,
    })),
  );
  const update = (next: typeof rows) => {
    setRows(next);
    onChange(Object.fromEntries(next.map((entry) => [entry.name, entry.value])));
  };
  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="text-sm font-semibold">{label}</legend>
      {rows.map((entry, index) => (
        <div key={entry.id} className="flex gap-2">
          <Input
            aria-label={moduleI18n.t("core:copy.settingName", { value0: index + 1 })}
            value={entry.name}
            onChange={(event) =>
              update(
                rows.map((row) =>
                  row.id === entry.id ? { ...row, name: event.target.value } : row,
                ),
              )
            }
          />
          <Input
            aria-label={moduleI18n.t("core:copy.settingValue", { value0: index + 1 })}
            value={String(entry.value)}
            onChange={(event) => {
              const raw = event.target.value;
              update(
                rows.map((row) =>
                  row.id === entry.id
                    ? {
                        ...row,
                        value:
                          raw === "true"
                            ? true
                            : raw === "false"
                              ? false
                              : raw !== "" && Number.isFinite(Number(raw))
                                ? Number(raw)
                                : raw,
                      }
                    : row,
                ),
              );
            }}
          />
          <Button
            aria-label={moduleI18n.t("core:copy.removeSetting", { value0: index + 1 })}
            variant="secondary"
            onClick={() => update(rows.filter((row) => row.id !== entry.id))}
          >
            {moduleI18n.t("core:copy.remove")}
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          update([...rows, { id: crypto.randomUUID(), name: `volba${rows.length + 1}`, value: "" }])
        }
      >
        {moduleI18n.t("core:copy.addSetting")}
      </Button>
    </fieldset>
  );
}
