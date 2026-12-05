import { useAuthUser } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { schoolQueries } from "../queries";
import { schoolRole } from "../roles";

export function useChildren() {
  const user = useAuthUser();
  const parent = schoolRole(user) === "parent";
  const children = useQuery({
    ...schoolQueries.children(),
    enabled: parent && !!user?.permissions?.includes("profile.self.read"),
  });
  return { parent, children };
}
