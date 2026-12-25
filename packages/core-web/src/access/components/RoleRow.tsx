import type { RoleRead } from "@bod/api-client/types.gen";
import type { ContentValue } from "../../ui/feedback/AsyncContent";

import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { RowActions } from "../../ui/actions/RowActions";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueText } from "../../ui/layout/ValueText";
import { LoginPolicyDialog } from "./LoginPolicyDialog";

export function RoleRow({
  value,
  onEdit,
  onDelete,
}: {
  value: ContentValue<RoleRead>;
  onEdit: (role: RoleRead) => void;
  onDelete: (role: RoleRead) => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const role = value.status === "ready" ? value.data : null;
  if (!role) return <RecordRow pending />;
  return (
    <>
      <RecordRow
        title={role.name}
        metadata={
          <>
            <ValueText kind="role">{role.code}</ValueText>
            <ValueText kind="count">
              {t("access.permissionCount", { count: role.permission_codes?.length ?? 0 })}
            </ValueText>
          </>
        }
        actions={
          <RowActions
            label={role.name}
            primary={{ label: t("access.edit"), onClick: () => onEdit(role) }}
            actions={[
              { label: t("methods.policy"), onClick: () => setOpen(true) },
              { label: t("access.delete"), tone: "danger", onClick: () => onDelete(role) },
            ]}
          />
        }
      >
        {role.description && <p>{role.description}</p>}
      </RecordRow>
      {open && <LoginPolicyDialog role={role} onClose={() => setOpen(false)} />}
    </>
  );
}
