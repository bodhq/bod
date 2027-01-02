import { usePermissions, useQueryValue, useTranslation } from "@bod/core";

import { gradingAreas } from "../areas";

export function useGradingNavigation() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const { items } = gradingAreas(can);

  const [area, setArea] = useQueryValue("area", "book");
  const selected = items.find((item) => item.id === area)?.id ?? items[0]?.id ?? "book";
  return {
    selected,
    contentKey: selected,
    navigation: {
      label: t("pageTitle"),
      value: selected,
      onChange: (value: string) => setArea(value, { assessment: "", grade: "", gradeTools: "" }),
      items,
    },
  };
}
