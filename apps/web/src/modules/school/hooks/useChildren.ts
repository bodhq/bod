"use client";
import { useQuery } from "@tanstack/react-query";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";

import { schoolQueries } from "../queries";

export function useChildren() {
  const user = useAuthUser();
  const parent = schoolRole(user) === "parent";
  const children = useQuery({
    ...schoolQueries.children(),
    enabled: parent && !!user?.permissions?.includes("profile.self.read"),
  });
  return { parent, children };
}
