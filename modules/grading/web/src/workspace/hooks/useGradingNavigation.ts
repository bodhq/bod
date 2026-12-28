import { usePermissions, useQueryValue, useSearchParams, useTranslation } from "@bod/core";

import { gradingAreas } from "../areas";

export function useGradingNavigation() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const { book, classification, policies, items } = gradingAreas(can);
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
      items,
    },
  };
}
