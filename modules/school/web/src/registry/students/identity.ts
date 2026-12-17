import type { RegistryStudentRead } from "@bod/api-client";

export function hasLinkConflict(row: RegistryStudentRead) {
  return (
    !!row.link_conflict ||
    (!!row.linked_user_id &&
      (row.account_status === "missing" ||
        (!!row.account_id && row.linked_user_id !== row.account_id)))
  );
}

export function canIssueStudentAccount(row: RegistryStudentRead) {
  return (
    !!row.person_id &&
    row.account_status === "missing" &&
    !row.linked_user_id &&
    !row.account_id &&
    !row.dm_user_id &&
    !row.link_conflict
  );
}

export function unconfirmedAccount(row: RegistryStudentRead) {
  return (
    !row.linked_user_id &&
    !!(row.account_id || row.dm_user_id || (row.account_status && row.account_status !== "missing"))
  );
}

export function needsReview(row: RegistryStudentRead) {
  return (
    hasLinkConflict(row) ||
    unconfirmedAccount(row) ||
    row.account_name_status === "incomplete" ||
    row.account_name_status === "differs"
  );
}

export function studentAccountLabel(row: RegistryStudentRead) {
  if (hasLinkConflict(row)) return "registry.linkConflict";
  if (unconfirmedAccount(row)) return "registry.notConfirmed";
  if (!row.linked_user_id)
    return row.account_status === "missing" ? "registry.missingAccount" : "registry.unlinked";
  if (row.account_name_status === "differs") return "registry.differs";
  if (row.account_name_status === "incomplete") return "registry.incomplete";
  if (row.account_status === "pending") return "registry.pendingAccount";
  if (row.account_status === "inactive") return "registry.inactive";
  return row.account_status === "active" ? "registry.activeAccount" : "registry.matches";
}
