import { usePermissions, useQueryValue, useTranslation, ViewSwitcher } from "@bod/core";
import { BookOpen, ClipboardList, GraduationCap, Scale } from "lucide-react";

import { AssessmentsView } from "../../assessments/views/AssessmentsView";
import { ClassificationView } from "../../classification/views/ClassificationView";
import { GradebookView } from "../../gradebook/views/GradebookView";
import { PoliciesView } from "../../policies/views/PoliciesView";
export function GradingView() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const classification = [
    "grading.classification.decide",
    "grading.classification.close",
    "grading.classification.correct",
    "grading.manage",
    "grading.write",
  ].some(can);
  const policies =
    can("grading.manage") ||
    can("grading.policy.approve") ||
    can("grading.policy.override") ||
    can("grading.write");
  const book = can("grading.read") || can("grading.manage") || can("grading.write");
  const [area, setArea] = useQueryValue("area", "book");
  const selected =
    (area === "classification" && classification) || (area === "policies" && policies)
      ? area
      : book
        ? area === "assessments"
          ? "assessments"
          : "book"
        : classification
          ? "classification"
          : "policies";
  const navigation = (
    <ViewSwitcher
      label={t("pageTitle")}
      value={selected}
      onChange={(value) => setArea(value, { assessment: "", grade: "", gradeTools: "" })}
      items={[
        ...(book
          ? [
              { id: "book", title: t("gradebook"), icon: BookOpen },
              { id: "assessments", title: t("assessments"), icon: ClipboardList },
            ]
          : []),
        ...(classification
          ? [{ id: "classification", title: t("classification"), icon: GraduationCap }]
          : []),
        ...(policies ? [{ id: "policies", title: t("policies"), icon: Scale }] : []),
      ]}
    />
  );
  if (selected === "classification") return <ClassificationView navigation={navigation} />;
  if (selected === "policies" && policies) return <PoliciesView navigation={navigation} />;
  return selected === "assessments" ? (
    <AssessmentsView navigation={navigation} />
  ) : (
    <GradebookView navigation={navigation} />
  );
}
