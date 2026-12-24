import { DetailSection, Dialog, NavigationButton, useTranslation } from "@bod/core";
import { useState } from "react";

// pro dalsi krok podle stavu rozvrhu, nenahrazuj jim navigaci.
export function TimetableGuide() {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavigationButton aria-label={t("guide.open")} size="default" onClick={() => setOpen(true)}>
        {t("guide.open")}
      </NavigationButton>
      {open && (
        <Dialog open title={t("guide.title")} onClose={() => setOpen(false)} showCancel>
          <div className="ui-stack">
            <p>{t("planner.planAndDraft")}</p>
            <DetailSection title={t("guide.prepareTitle")}>
              <p>{t("guide.prepareHint")}</p>
            </DetailSection>
            <DetailSection title={t("guide.placeTitle")}>
              <ol className="ui-stack">
                <li>{t("guide.select")}</li>
                <li>{t("guide.place")}</li>
                <li>{t("guide.repeat")}</li>
              </ol>
            </DetailSection>
            <DetailSection title={t("guide.reviewTitle")}>
              <p>{t("guide.reviewHint")}</p>
            </DetailSection>
            <DetailSection title={t("guide.generationTitle")}>
              <p>{t("guide.generationHint")}</p>
            </DetailSection>
          </div>
        </Dialog>
      )}
    </>
  );
}
