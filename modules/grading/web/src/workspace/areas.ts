import { i18n } from "@bod/core";
import { BookOpen, ClipboardList, GraduationCap, Scale } from "lucide-react";

export function gradingAreas(can: (permission: string) => boolean) {
  const classification = [
    "grading.classification.decide",
    "grading.classification.close",
    "grading.classification.correct",
    "grading.manage",
    "grading.write",
  ].some(can);
  const policies =
    can("school.manage") &&
    (can("grading.manage") ||
      can("grading.policy.approve") ||
      can("grading.policy.override") ||
      can("grading.write"));
  const book = can("grading.read") || can("grading.manage") || can("grading.write");
  return {
    book,
    classification,
    policies,
    items: [
      ...(book
        ? [
            { id: "book", title: i18n.t("grading:gradebook"), icon: BookOpen },
            { id: "assessments", title: i18n.t("grading:assessments"), icon: ClipboardList },
          ]
        : []),
      ...(classification
        ? [{ id: "classification", title: i18n.t("grading:classification"), icon: GraduationCap }]
        : []),
      ...(policies ? [{ id: "policies", title: i18n.t("grading:policies"), icon: Scale }] : []),
    ],
  };
}
