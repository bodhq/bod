import {
  Badge,
  BadgeGroup,
  Button,
  ButtonLink,
  Checkbox,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  rowLabel,
  useTranslation,
  ValueText,
} from "@bod/core";

import { StudentImport } from "../student-import/StudentImport";
import { useStudentFamilies } from "./useStudentFamilies";

export function StudentFamilies({ studentId }: { studentId?: string } = {}) {
  const { t } = useTranslation("school");
  const model = useStudentFamilies(studentId);
  const { accounts, links, users, parentsFor, filtered, selected, save } = model;
  const pending = accounts.isPending || links.isPending;
  const failed = accounts.isError || links.isError;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("families.title")}
        description={
          <>
            {t("families.description")} {model.canManage && t("families.accountsHint")}
          </>
        }
        actions={
          model.canManage && (
            <>
              {!studentId && <StudentImport />}
              <ButtonLink variant="secondary" href="/app/settings/access">
                {t("families.accounts")}
              </ButtonLink>
            </>
          )
        }
      />
      {!studentId && (
        <Input
          label={t("families.search")}
          fieldWidth="standard"
          value={model.search}
          onChange={(event) => model.setSearch(event.target.value)}
        />
      )}
      {failed ? (
        <ErrorState
          error={accounts.error ?? links.error}
          onRetry={() => {
            void accounts.refetch();
            void links.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            label={t("families.title")}
            pending={pending}
            rows={filtered}
            getKey={(user) => user.id}
            columns={[
              {
                key: "student",
                label: t("families.student"),
                render: (user) => (
                  <div>
                    <p className="font-semibold">{rowLabel(user)}</p>
                    <p className="text-sm text-(--color-muted-foreground)">{user.username}</p>
                  </div>
                ),
              },
              {
                key: "parents",
                label: t("families.parents"),
                render: (user) => {
                  const relatives = parentsFor(user.id);
                  return relatives.length ? (
                    <div className="ui-stack">
                      {relatives.map((link) => {
                        const parent = users.find((item) => item.id === link.parent_id);
                        return (
                          <div key={String(link.parent_id)}>
                            <p>{parent ? rowLabel(parent) : t("families.unavailable")}</p>
                            {parent?.email && (
                              <p className="text-sm text-(--color-muted-foreground) break-all">
                                {parent.email}
                              </p>
                            )}
                            {parent?.phone && (
                              <p className="text-sm text-(--color-muted-foreground)">
                                {parent.phone}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <ValueText>{t("families.unassigned")}</ValueText>
                  );
                },
              },
            ]}
            actions={
              model.canManage
                ? (user) => (
                    <Button
                      variant="secondary"
                      onClick={() => model.edit(user.id)}
                      aria-label={moduleI18n.t("school:copy.label", {
                        value0: t("families.edit"),
                        value1: rowLabel(user),
                      })}
                    >
                      {t("families.edit")}
                    </Button>
                  )
                : undefined
            }
          />
          {!pending && !filtered.length && <EmptyState title={t("families.noStudents")} />}
        </>
      )}
      {selected && (
        <Dialog
          open
          title={moduleI18n.t("school:copy.label", {
            value0: t("families.parents"),
            value1: rowLabel(selected),
          })}
          description={t("families.selectionHint")}
          onClose={model.close}
          busy={save.isPending}
        >
          <div className="ui-stack">
            <p className="text-sm text-(--color-muted-foreground)">{selected.username}</p>
            <BadgeGroup>
              <Badge kind="count">
                {t("families.selected", { count: model.selectedIds.length })}
              </Badge>
            </BadgeGroup>
            <Input
              label={t("families.parentSearch")}
              value={model.parentSearch}
              onChange={(event) => model.setParentSearch(event.target.value)}
            />
            {model.parents.map((parent) => (
              <Checkbox
                key={parent.id}
                disabled={
                  save.isPending || (!parent.is_active && !model.selectedIds.includes(parent.id))
                }
                checked={model.selectedIds.includes(parent.id)}
                onChange={(event) =>
                  model.setSelectedIds((ids) =>
                    event.target.checked
                      ? [...ids, parent.id]
                      : ids.filter((id) => id !== parent.id),
                  )
                }
                label={
                  <span>
                    <span className="block font-medium">{rowLabel(parent)}</span>
                    <span className="block text-sm text-(--color-muted-foreground) break-all">
                      {parent.email ?? parent.username}
                      {!parent.is_active ? ` (${t("families.inactive")})` : ""}
                    </span>
                  </span>
                }
              />
            ))}
            {!model.parents.length && <EmptyState title={t("families.noParents")} />}
            {save.isError && <ErrorState error={save.error} message={t("families.saveError")} />}
            <FormActions
              onSubmit={() => save.mutate()}
              onCancel={model.close}
              dirty={model.dirty}
              pending={save.isPending}
              disabled={!model.dirty}
              submitLabel={t("families.save")}
            />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
