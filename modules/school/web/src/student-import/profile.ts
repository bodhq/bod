import type { ProfileDescription } from "@bod/api-client/types.gen";

import { zMigrationProfile } from "@bod/api-client/zod.gen";

// server nabizi profily, web umi zobrazit nahled jen pro overenou revizi importu osob
const personImport = {
  id: "school-person-csv",
  revision: 1,
  permissions: ["school.manage", "people.manage"],
  columns: ["external_id", "first_name", "last_name", "role"],
} as const;

export const contractVersion = zMigrationProfile.shape.contract_version.parse(undefined);
const format = zMigrationProfile.shape.format.parse(undefined);

export function profileIssue(
  { profile, approval_digest }: ProfileDescription,
  coreVersion: string,
  activeModules: readonly string[],
) {
  if (profile.profile_id !== personImport.id || profile.source !== personImport.id)
    return "profiles.unknown";
  if (profile.revision !== personImport.revision) return "profiles.unsupportedRevision";
  if (profile.contract_version !== contractVersion || profile.format !== format)
    return "profiles.unsupportedContract";
  if (
    profile.dependencies.length !== 1 ||
    profile.dependencies[0] !== "school" ||
    profile.permissions.length !== personImport.permissions.length ||
    !personImport.permissions.every((permission) => profile.permissions.includes(permission))
  )
    return "profiles.changedAccess";
  if (
    Object.keys(profile.columns).length !== personImport.columns.length ||
    !personImport.columns.every((key) => profile.columns[key] === key)
  )
    return "profiles.changedMapping";
  if (!approval_digest.trim()) return "profiles.missingDigest";
  if (profile.core_version !== coreVersion) return "profiles.coreMismatch";
  if (!profile.dependencies.every((id) => activeModules.includes(id)))
    return "profiles.incompatible";
  return undefined;
}
