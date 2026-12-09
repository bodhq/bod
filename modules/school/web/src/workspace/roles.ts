import type { User } from "@bod/core";

export function schoolRole(user: User | null) {
  const context = user?.active_context ?? user?.active_role;
  return ["student", "parent", "teacher"].includes(context ?? "") ? context : null;
}
