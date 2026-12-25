import type { GradeRead } from "@bod/api-client";

import {
  addDays,
  DateText,
  DetailList,
  NavigationButton,
  Panel,
  PanelHeader,
  useAuthUser,
  usePermissions,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { Accessibility, ClipboardPenLine, Scale } from "lucide-react";

import { Adjustments } from "../components/Adjustments";
import { ClassificationDrafts } from "../components/ClassificationDrafts";
import { ClassificationReviews } from "../components/ClassificationReviews";

export function AcademicTools({
  grade,
  identity,
  area,
  onAreaChange,
  onClose,
}: {
  grade: GradeRead;
  identity: { student: string; subject: string; group: string };
  area: string;
  onAreaChange: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const teacher = schoolRole(useAuthUser()) === "teacher";
  const items = [
    ...(can("grading.write") || can("grading.manage")
      ? [{ id: "drafts", title: t("academic.drafts"), icon: ClipboardPenLine }]
      : []),
    ...(can("grading.adjustments.manage") || (teacher && can("grading.write"))
      ? [{ id: "adjustments", title: t("academic.adjustments"), icon: Accessibility }]
      : []),
    ...(can("grading.manage")
      ? [{ id: "reviews", title: t("academic.reviews"), icon: Scale }]
      : []),
  ];
  const current = items.find((item) => item.id === area)?.id ?? items[0]?.id;
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("academic.title")}
          actions={
            <NavigationButton size="default" onClick={onClose}>
              {t("academic.back")}
            </NavigationButton>
          }
        />
        <DetailList
          layout="columns"
          items={[
            { key: "student", label: t("student"), value: identity.student },
            { key: "subject", label: t("subject"), value: identity.subject },
            { key: "group", label: t("group"), value: identity.group },
            {
              key: "period",
              label: t("period"),
              value: (
                <>
                  <DateText value={grade.period_from} />
                  {" – "}
                  <DateText value={addDays(grade.period_to, -1)} />
                </>
              ),
            },
          ]}
        />
        <ViewSwitcher
          label={t("academic.title")}
          value={current ?? ""}
          onChange={onAreaChange}
          items={items}
        />
      </Panel>
      {current === "drafts" ? (
        <ClassificationDrafts key={grade.id} grade={grade} />
      ) : current === "adjustments" ? (
        <Adjustments key={grade.id} grade={grade} />
      ) : current === "reviews" ? (
        <ClassificationReviews key={grade.id} grade={grade} />
      ) : null}
    </div>
  );
}
