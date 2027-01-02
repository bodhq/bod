import { useAuthUser, usePermissions, useQueryValue } from "@bod/core";

import { assignmentAreas } from "../areas";

// stejna dostupnost zalozek pri nacitani i po otevreni agendy.
export function useAssignmentNavigation() {
  const can = usePermissions();
  const user = useAuthUser();
  const student = (user?.active_context ?? user?.active_role) === "student";
  const [requested, setArea] = useQueryValue("assignmentArea", "assignments");
  const { items, canHost } = assignmentAreas(can, student);
  const area = items.some((item) => item.id === requested) ? requested : items[0]?.id;
  return { area, items, canHost, setArea };
}
