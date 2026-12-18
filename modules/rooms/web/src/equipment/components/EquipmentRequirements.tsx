import type { RecordControlProps } from "@bod/core";

import {
  Button,
  ErrorState,
  Input,
  LoadingState,
  Select,
  useTranslation,
  ValueText,
} from "@bod/core";
import { X } from "lucide-react";

import { useEquipmentTypes } from "../api";

export function EquipmentRequirements(props: RecordControlProps) {
  const entries = props.value && typeof props.value === "object" ? Object.entries(props.value) : [];
  if (!props.onChange && !entries.length) return null;
  return (
    <Requirements
      {...props}
      items={new Map(entries.map(([code, amount]) => [code, Number(amount)]))}
    />
  );
}

function Requirements({
  items,
  label,
  onChange,
}: RecordControlProps & { items: Map<string, number> }) {
  const { t } = useTranslation("rooms");
  const types = useEquipmentTypes();
  const catalog = new Map(types.data?.map((item) => [item.code, item]));
  const name = (code: string) => catalog.get(code)?.name ?? code;
  if (!onChange)
    return (
      <ValueText>
        {[...items]
          .map(([code, count]) => t("equipment.requiredCount", { item: name(code), count }))
          .join(", ")}
      </ValueText>
    );
  if (types.isPending) return <LoadingState layout="inline" />;
  if (types.isError) return <ErrorState error={types.error} onRetry={types.refetch} />;
  const available = types.data.filter((type) => type.is_active && !items.has(type.code));
  const change = (code: string, count: number | null) => {
    const next = new Map(items);
    if (count === null) next.delete(code);
    else next.set(code, count);
    onChange(Object.fromEntries(next));
  };
  return (
    <div className="ui-stack" data-compact="true">
      {!items.size && !available.length ? (
        <p>{t("equipment.noAvailable")}</p>
      ) : (
        available.length > 0 &&
        items.size < 100 && (
          <Select
            label={label}
            value=""
            searchable
            onValueChange={(code) => {
              if (code && !items.has(code)) change(code, 1);
            }}
          >
            <option value="">{t(items.size ? "equipment.add" : "equipment.optional")}</option>
            {available.map((type) => (
              <option key={type.code} value={type.code}>
                {type.name}
              </option>
            ))}
          </Select>
        )
      )}
      {[...items].map(([code, count]) => (
        <div key={code} className="ui-stack" data-compact="true">
          <div className="flex items-end gap-3">
            <Input
              className="min-w-0 flex-1"
              required
              type="number"
              label={t("equipment.minimum", { item: name(code) })}
              min={1}
              max={10000}
              step={1}
              value={count || ""}
              onChange={(e) => change(code, Number(e.target.value))}
            />
            <Button
              type="button"
              size="icon"
              aria-label={t("equipment.removeItem", { item: name(code) })}
              title={t("equipment.removeItem", { item: name(code) })}
              variant="secondary"
              tone="danger"
              onClick={() => change(code, null)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          {!catalog.get(code)?.is_active && <p role="alert">{t("equipment.replaced")}</p>}
        </div>
      ))}
    </div>
  );
}
