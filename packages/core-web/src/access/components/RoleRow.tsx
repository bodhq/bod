import type { RoleRead } from "@bod/api-client/types.gen";
import type { ContentValue } from "../../ui/feedback/AsyncContent";

import { useTranslation } from "../../i18n/runtime";
import { RowActions } from "../../ui/actions/RowActions";
import { Badge } from "../../ui/feedback/Badge";
import { RecordRow } from "../../ui/layout/RecordRow";

export function RoleRow({
  value,
  onEdit,
  onDelete,
}: {
  value: ContentValue<RoleRead>;
  onEdit: (role: RoleRead) => void;
  onDelete: (role: RoleRead) => void;
}) {
  const { t } = useTranslation();
  const role = value.status === "ready" ? value.data : null;
  if (!role) return <RecordRow pending />;
  return (
    <RecordRow
      title={role.name}
      metadata={
        <>
          <Badge kind="role">{role.code}</Badge>
          <Badge kind="count">
            {t("access.permissionCount", { count: role.permission_codes?.length ?? 0 })}
          </Badge>
        </>
      }
      actions={
        <RowActions
          label={role.name}
          primary={{ label: t("access.edit"), onClick: () => onEdit(role) }}
          actions={[{ label: t("access.delete"), tone: "danger", onClick: () => onDelete(role) }]}
        />
      }
    >
      {role.description && <p>{role.description}</p>}
    </RecordRow>
  );
}
