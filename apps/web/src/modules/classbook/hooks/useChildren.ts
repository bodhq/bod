"use client";
import { useQuery } from "@tanstack/react-query";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";
import { classbookQueries } from "@/modules/classbook/queries";

export function useChildren() {
  const user = useAuthUser();
  const parent = schoolRole(user) === "parent";
  const children = useQuery({
    ...classbookQueries.children(),
    enabled: parent && !!user?.permissions?.includes("classbook.read"),
  });
  return { parent, children };
}
