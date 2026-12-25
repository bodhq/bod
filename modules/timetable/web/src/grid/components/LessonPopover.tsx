import type { ComponentProps, ReactNode } from "react";

import { NavigationButton, PanelHeader, Popover, useTranslation } from "@bod/core";
import { X } from "lucide-react";

// pro kratky nahled hodiny u bunky, delsi upravu otevri v editoru.
export function LessonPopover({
  title,
  trigger,
  children,
}: {
  title: string;
  trigger: ComponentProps<typeof Popover>["trigger"];
  children: ReactNode;
}) {
  const { t } = useTranslation("timetable");
  return (
    <Popover contextual lazy label={title} size="detail" trigger={trigger}>
      {(close) => (
        <div className="ui-stack">
          <PanelHeader
            actionLayout="fixed"
            title={title}
            actions={
              <NavigationButton aria-label={t("copy.close")} onClick={close}>
                <X size={17} />
              </NavigationButton>
            }
          />
          {children}
        </div>
      )}
    </Popover>
  );
}
