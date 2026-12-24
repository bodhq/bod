import { Paperclip, X } from "lucide-react";
import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { AttachmentPreview } from "./AttachmentPreview";

// pro jiz ulozene soubory, cekajici zobraz v AttachmentQueue.
export function StoredAttachments({
  ids,
  label,
  onChange,
}: {
  ids: string[];
  label: string;
  onChange?: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [selected, select] = useState("");
  const name = (index: number) => t("media.position", { current: index + 1, count: ids.length });
  return (
    <>
      {ids.map((id, index) => (
        <div className="page-actions" key={id}>
          <NavigationButton size="default" onClick={() => select(id)}>
            <Paperclip size={16} aria-hidden="true" />
            {name(index)}
          </NavigationButton>
          {onChange && (
            <NavigationButton
              aria-label={t("copy.labelValue", { label: t("media.remove"), value: name(index) })}
              onClick={() => onChange(ids.filter((item) => item !== id))}
            >
              <X aria-hidden="true" size={16} />
            </NavigationButton>
          )}
        </div>
      ))}
      {selected && ids.includes(selected) && (
        <AttachmentPreview
          id={selected}
          name={name(ids.indexOf(selected))}
          sourceLabel={label}
          onClose={() => select("")}
        />
      )}
    </>
  );
}
