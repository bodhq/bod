import type { PermissionRead } from "@bod/api-client/types.gen";
import type { ContentValue } from "../../ui/feedback/AsyncContent";

import { Skeleton } from "../../ui/feedback/Skeleton";
import { Checkbox } from "../../ui/forms/Checkbox";
import { usePermissionLabel } from "../hooks/usePermissionLabel";

export function PermissionOption({
  value,
  selected,
  onChange,
  disabled = false,
}: {
  value: ContentValue<PermissionRead>;
  selected: string[];
  disabled?: boolean;
  onChange: (code: string, checked: boolean) => void;
}) {
  const permission = value.status === "ready" ? value.data : null;
  const permissionLabel = usePermissionLabel(permission ? [permission] : []);
  return (
    <Checkbox
      label={permission ? permissionLabel(permission.code) : <Skeleton />}
      title={permission?.code}
      disabled={disabled || !permission}
      checked={permission ? selected.includes(permission.code) : false}
      onChange={(event) => permission && onChange(permission.code, event.target.checked)}
    />
  );
}
