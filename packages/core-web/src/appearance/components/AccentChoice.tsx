import { Check } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { accentOptions } from "../../ui/styles/accents";

// pro vyber akcentu v nastaveni i nahledu, ulozeni hodnoty ridi rodic
export function AccentChoice({
  value,
  onChange,
  showLabel = false,
}: {
  value: string;
  onChange: (value: string) => void;
  showLabel?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup
      label={t("appearance.accent")}
      layout="swatches"
      showLabel={showLabel}
      value={value}
      onChange={onChange}
      options={accentOptions.map((value) => ({
        value,
        label: t(`appearance.${value}`),
        content: (
          <span
            aria-hidden="true"
            className="ui-swatch"
            style={{ backgroundColor: `var(--swatch-${value})` }}
          >
            <Check size={16} strokeWidth={2.5} />
          </span>
        ),
      }))}
    />
  );
}
