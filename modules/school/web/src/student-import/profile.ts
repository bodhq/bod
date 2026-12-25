import type { ProfileDescription } from "@bod/api-client/types.gen";

import { zMigrationProfile } from "@bod/api-client/zod.gen";

import personImport from "./person-profile.json";

export const contractVersion = zMigrationProfile.shape.contract_version.parse(undefined);
const format = zMigrationProfile.shape.format.parse(undefined);

export function profileIssue(
  { profile, approval_digest }: ProfileDescription,
  coreVersion: string,
  activeModules: readonly string[],
) {
  if (!zMigrationProfile.safeParse(profile).success) return "profiles.unsupportedContract";
  if (profile.profile_id !== personImport.id || profile.source !== personImport.id)
    return "profiles.unknown";
  if (profile.revision !== personImport.revision) return "profiles.unsupportedRevision";
  if (profile.contract_version !== contractVersion || profile.format !== format)
    return "profiles.unsupportedContract";
  if (
    profile.dependencies.length !== personImport.dependencies.length ||
    !personImport.dependencies.every((id) => profile.dependencies.includes(id)) ||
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
