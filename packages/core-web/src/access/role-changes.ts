import type { RoleRead } from "@bod/api-client/types.gen";

export function permissionChanges(before: string[], after: string[]) {
  const previous = new Set(before);
  const next = new Set(after);
  return {
    added: [...next].filter((code) => !previous.has(code)),
    removed: [...previous].filter((code) => !next.has(code)),
  };
}

export function roleChanged(original: RoleRead, current?: Omit<RoleRead, "revision">) {
  if (!current || current.code !== original.code) return true;
  const { added, removed } = permissionChanges(
    original.permission_codes ?? [],
    current.permission_codes ?? [],
  );
  return (
    original.name !== current.name ||
    (original.description ?? "") !== (current.description ?? "") ||
    (original.school_role_code ?? "") !== (current.school_role_code ?? "") ||
    added.length > 0 ||
    removed.length > 0
  );
}
