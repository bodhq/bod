import { Dialog, InfoButton, InfoSection, Stack, useTranslation } from "@bod/core";
import { ListOrdered, WandSparkles } from "lucide-react";
import { useState } from "react";

// pro dalsi krok podle stavu rozvrhu, nenahrazuj jim navigaci.
export function TimetableGuide({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <InfoButton label={t("guide.open")} onClick={() => setOpen(true)} guide compact={compact} />
      {open && (
        <Dialog open title={t("guide.title")} onClose={() => setOpen(false)} showCancel>
          <Stack>
            <InfoSection
              title={t("guide.open")}
              icon={<ListOrdered size={18} />}
              items={[
                { key: "prepare", label: t("guide.prepareTitle"), content: t("guide.prepareHint") },
                {
                  key: "place",
                  label: t("guide.placeTitle"),
                  content: (
                    <Stack spacing="related">
                      <p>{t("guide.select")}</p>
                      <p>{t("guide.place")}</p>
                      <p>{t("guide.repeat")}</p>
                    </Stack>
                  ),
                },
                { key: "review", label: t("guide.reviewTitle"), content: t("guide.reviewHint") },
              ]}
            />
            <InfoSection
              title={t("guide.generationTitle")}
              icon={<WandSparkles size={18} />}
              items={[
                { key: "generation", content: t("guide.generationHint") },
                { key: "draft", content: t("planner.planAndDraft") },
              ]}
            />
          </Stack>
        </Dialog>
      )}
    </>
  );
}
