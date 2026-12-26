import { X } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../../ui/navigation/NavigationButton";

export function RemoveAttachmentButton({
  name,
  disabled,
  onRemove,
}: {
  name: string;
  disabled?: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const label = t("media.remove");
  return (
    <NavigationButton
      title={label}
      aria-label={t("copy.labelValue", { label, value: name })}
      disabled={disabled}
      onClick={onRemove}
    >
      <X aria-hidden="true" size={17} />
    </NavigationButton>
  );
}
