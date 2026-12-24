import type { useRoomStudio } from "../hooks/useRoomStudio";

import { ChoiceGroup, useTranslation } from "@bod/core";

// pro vyber budovy pred vyberem mistnosti, zachovej rozsah skoly.
export function BuildingSelector({
  locations,
  building,
  setBuilding,
}: Pick<ReturnType<typeof useRoomStudio>, "locations" | "building" | "setBuilding">) {
  const { t } = useTranslation("rooms");
  return (
    <ChoiceGroup
      variant="filter"
      layout="scroll"
      stretch={false}
      label={t("copy.buildings")}
      value={building}
      onChange={setBuilding}
      options={[
        { value: "", label: t("directory.all") },
        ...locations.map((item) => ({ value: item.id, label: item.name })),
      ]}
    />
  );
}
