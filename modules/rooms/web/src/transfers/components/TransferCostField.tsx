import { Slider, useTranslation } from "@bod/core";

import { displayCost, relativeCost } from "../connections";

// pro zadani narocnosti presunu, nezamenuj nezadanou hodnotu s nulou.
export function TransferCostField({
  label,
  description = "",
  value,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("rooms");
  const number = Number(value.replace(",", "."));
  let valid = true;
  try {
    relativeCost(value);
  } catch {
    valid = false;
  }
  const nearest = valid ? Math.max(1, Math.min(10, Math.round(number * 10) / 10)) : 1;
  const onScale = valid && Math.abs(nearest - number) < 0.000001;
  return (
    <div className="ui-stack transfer-cost-field">
      <Slider
        label={label}
        description={t("cost.scaleHint", { description }).trim()}
        min={1}
        max={10}
        step={0.1}
        coarseStep={1}
        value={nearest}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      />
      {!onScale && (
        <p className="text-sm text-(--color-muted-foreground)">
          {valid ? t("cost.originalValue", { value: displayCost(value) }) : t("cost.invalidValue")}
        </p>
      )}
    </div>
  );
}
