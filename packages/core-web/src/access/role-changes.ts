import type { RoleRead } from "@bod/api-client/types.gen";

export function permissionChanges(before: string[], after: string[]) {
  const previous = new Set(before);
  const next = new Set(after);
  return {
    added: [...next].filter((code) => !previous.has(code)),
    removed: [...previous].filter((code) => !next.has(code)),
  };
}

// stary katalog revizi nevraci. nikdy ji neodvozujeme z aktualnich dat pri ukladani.
export function roleRevision(role: RoleRead) {
  return "revision" in role && typeof role.revision === "string" ? role.revision : undefined;
}

export function roleChanged(original: RoleRead, current?: RoleRead) {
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
