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
    <label className="flex min-w-0 items-start gap-2 rounded-lg bg-(--color-surface-200) p-3 text-sm">
      <Checkbox
        className="mt-1"
        disabled={disabled || !permission}
        checked={permission ? selected.includes(permission.code) : false}
        onChange={(event) => permission && onChange(permission.code, event.target.checked)}
      />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {permission ? permissionLabel(permission.code) : <Skeleton />}
        </span>
        <code className="text-xs text-(--color-muted-foreground)">
          {permission ? permission.code : <Skeleton />}
        </code>
      </span>
    </label>
  );
}
