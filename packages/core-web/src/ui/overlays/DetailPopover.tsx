import type { ComponentProps, ReactNode } from "react";

import { X } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { Popover } from "./Popover";

// pro cteni zaznamu vedle jeho zdroje, formular patri do dialogu.
export function DetailPopover({
  title,
  trigger,
  children,
}: {
  title: string;
  trigger: ComponentProps<typeof Popover>["trigger"];
  children: ReactNode;
}) {
  return (
    <Popover contextual lazy label={title} size="detail" trigger={trigger}>
      {(close) => (
        <>
          <DetailBar title={title} close={close} />
          <div className="ui-detail-body">{children}</div>
        </>
      )}
    </Popover>
  );
}

// spolecne zahlavi nahledu a rychlych nabidek, zavreni zustava posledni akci
export function DetailBar({
  title,
  close,
  children,
}: {
  title: ReactNode;
  close: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header className="ui-detail-bar">
      <h3>{title}</h3>
      {children}
      <NavigationButton aria-label={t("common.close")} onClick={close}>
        <X aria-hidden="true" size={18} />
      </NavigationButton>
    </header>
  );
}
