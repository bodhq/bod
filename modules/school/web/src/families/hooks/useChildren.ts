import { useAuthUser, usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { schoolRole } from "../../workspace/roles";
import { schoolQueries } from "../queries";

export function useChildren(source?: {
  permission: string;
  query: ReturnType<typeof schoolQueries.children>;
}) {
  const user = useAuthUser();
  const parent = schoolRole(user) === "parent";
  const can = usePermissions();
  const scoped = source && can(source.permission) ? source : undefined;
  const children = useQuery({
    ...(scoped?.query ?? schoolQueries.children()),
    enabled: parent && can(scoped?.permission ?? "profile.self.read"),
  });
  return { parent, children };
}
