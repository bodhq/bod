import { DayNavigator, NavigationButton, PanelHeader, useTranslation } from "@bod/core";
import { SlidersHorizontal } from "lucide-react";

export function JournalHeader({
  day,
  onChange,
  progress,
  toolsOpen,
  onTools,
}: {
  day: string;
  onChange: (day: string) => void;
  progress?: string;
  toolsOpen?: boolean;
  onTools?: () => void;
}) {
  const { t } = useTranslation("classbook");
  return (
    <>
      <div className="journal-desktop">
        <PanelHeader
          variant="page"
          title={t("journal.lessons")}
          description={<span className="journal-progress">{progress}</span>}
        />
      </div>
      <div className="journal-quick-select">
        <DayNavigator value={day} onChange={onChange} />
        {onTools && (
          <NavigationButton
            className="journal-mobile"
            aria-label={t("journal.tools")}
            title={t("journal.tools")}
            aria-expanded={toolsOpen}
            onClick={onTools}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </NavigationButton>
        )}
      </div>
    </>
  );
}
