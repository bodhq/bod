import type { RoleRead } from "@bod/api-client/types.gen";
import type { ContentValue } from "../../ui/feedback/AsyncContent";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Badge, BadgeGroup } from "../../ui/feedback/Badge";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Panel } from "../../ui/layout/Panel";

export function RoleCard({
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
  return (
    <Panel
      as="article"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold wrap-anywhere">
          {role ? role.name : <Skeleton variant="title" />}
        </h3>
        <BadgeGroup className="mt-2">
          {role ? (
            <>
              <Badge>
                <code>{role.code}</code>
              </Badge>
              <Badge>
                {t("access.permissionCount", { count: role.permission_codes?.length ?? 0 })}
              </Badge>
            </>
          ) : (
            <>
              <Skeleton variant="badge" />
              <Skeleton variant="badge" />
            </>
          )}
        </BadgeGroup>
        {(!role || role.description) && (
          <p className="mt-2 text-sm text-(--color-muted-foreground) wrap-anywhere">
            {role ? role.description : <Skeleton />}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={!role} onClick={() => role && onEdit(role)}>
          {t("access.edit")}
        </Button>
        <Button
          tone="danger"
          size="sm"
          variant="secondary"
          disabled={!role}
          onClick={() => role && onDelete(role)}
        >
          {t("access.delete")}
        </Button>
      </div>
    </Panel>
  );
}
