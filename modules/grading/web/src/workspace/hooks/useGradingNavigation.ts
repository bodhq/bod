import { usePermissions, useQueryValue, useSearchParams, useTranslation } from "@bod/core";
import { BookOpen, ClipboardList, GraduationCap, Scale } from "lucide-react";

export function useGradingNavigation() {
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
  const params = useSearchParams();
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
  return {
    selected,
    contentKey:
      selected === "book"
        ? [selected, params.get("grade"), params.get("gradeTools")].join(":")
        : selected === "assessments"
          ? [selected, params.get("assessment")].join(":")
          : selected,
    navigation: {
      label: t("pageTitle"),
      value: selected,
      onChange: (value: string) => setArea(value, { assessment: "", grade: "", gradeTools: "" }),
      items: [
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
      ],
    },
  };
}
