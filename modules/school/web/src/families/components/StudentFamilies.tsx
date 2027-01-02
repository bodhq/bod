import {
  Badge,
  Button,
  Checkbox,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  LoadMore,
  i18n as moduleI18n,
  NavigationButton,
  NavigationLink,
  observeScrollEdges,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  RowActions,
  rowLabel,
  Stack,
  SupportingText,
  useAuthStore,
  usePageSeries,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { PersonCode } from "../../people/components/PersonCode";
import { StudentImport } from "../../student-import/views/StudentImport";
import { StudentDetailsButton } from "../../students/components/StudentDetails";
import { registryHref } from "../../workspace/school-navigation";
import { familyAccessQueries } from "../access/api";
import { FamilyAccessView } from "../access/views/AccessView";
import { familyLimit, useStudentFamilies } from "../hooks/useStudentFamilies";

// pro vazby zaka na rodinu, pro prepnuti ditete pouzij ChildPicker.
export function StudentFamilies({ studentId }: { studentId?: string } = {}) {
  const [focus] = useQueryValue("zak");
  const session = useAuthStore((state) => state.sessionVersion);
  return <StudentFamiliesView key={`${session}:${studentId ?? focus}`} studentId={studentId} />;
}

function StudentFamiliesView({ studentId }: { studentId?: string }) {
  const { t } = useTranslation("school");
  const model = useStudentFamilies(studentId);
  const can = usePermissions();
  const { directory, links, users, parentsFor, filtered, selected, save } = model;
  const [accessId, setAccessId] = useQueryValue("familyAccess", "");
  const [reviewOnly, review] = useState(false);

  const grants = usePageSeries(
    (offset) => ({
      ...familyAccessQueries.review(offset),
      enabled: model.canManage && !studentId && !model.focused,
    }),
    {
      size: 20,
      count: (p) => p.rows.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], rows: pages.flatMap((p) => p.rows) }),
    },
  );
  const accessStudent = users.find((user) => user.id === accessId);
  const pending = directory.isPending || links.isPending;
  const failed = directory.isError || links.isError;
  const accessDialog = !failed && !pending && accessStudent && model.canManage && (
    <FamilyAccessView
      student={accessStudent}
      users={users}
      parentIds={parentsFor(accessStudent.id).map((link) => String(link.parent_id))}
      onBack={() => setAccessId("")}
    />
  );
  return (
    <Panel stack>
      {accessDialog}
      <PanelHeader
        variant={studentId ? "section" : "page"}
        title={t("families.title")}
        description={t("families.description")}
      />
      <PanelToolbar align="end">
        {!studentId && !model.focused && !reviewOnly && (
          <Input
            type="search"
            label={t("families.search")}
            fieldWidth="standard"
            value={model.search}
            onChange={(event) => model.setSearch(event.target.value)}
          />
        )}

        {model.canManage && (
          <>
            {can("users.manage") && (
              <NavigationLink href="/app/settings/access">{t("families.accounts")}</NavigationLink>
            )}
            {!studentId && !model.focused && (
              <Button
                variant="secondary"
                onClick={() => {
                  review(!reviewOnly);
                }}
              >
                {reviewOnly
                  ? t("families.showAll")
                  : t("correction.checkGrants", {
                      count: grants.data?.total ?? grants.data?.rows.length ?? 0,
                    })}
              </Button>
            )}
            {model.focused && (
              <NavigationButton size="default" onClick={model.showAll}>
                {t("families.showAll")}
              </NavigationButton>
            )}
            {!studentId && !model.focused && can("people.manage") && <StudentImport />}
          </>
        )}
      </PanelToolbar>
      {failed ? (
        <ErrorState
          error={directory.error ?? links.error}
          onRetry={() => {
            void directory.refetch();
            void links.refetch();
          }}
        />
      ) : (
        <>
          {reviewOnly && !model.focused && model.canManage ? (
            grants.isError ? (
              <ErrorState error={grants.error} onRetry={grants.refetch} />
            ) : !grants.data || pending ? (
              <LoadingState />
            ) : (
              <>
                {grants.data.rows.length === 0 ? (
                  <EmptyState title={t("familyAccess.empty")} />
                ) : (
                  <ul className="ui-plain-list">
                    {grants.data.rows.map((row) => {
                      const child = model.byPerson.get(row.student_id);
                      const parent = model.byPerson.get(row.parent_id);
                      return (
                        <RecordRow
                          key={row.id}
                          title={child ? rowLabel(child) : t("families.unavailable")}
                          actions={
                            <Button
                              variant="secondary"
                              disabled={!child}
                              onClick={() => setAccessId(row.student_id)}
                            >
                              {t("correction.review")}
                            </Button>
                          }
                        >
                          {parent ? rowLabel(parent) : t("families.unavailable")}
                        </RecordRow>
                      );
                    })}
                  </ul>
                )}
                <LoadMore {...grants.continuation} />
              </>
            )
          ) : (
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
                      {user.recordCode ? (
                        <PersonCode code={user.recordCode} />
                      ) : (
                        <SupportingText>{user.username}</SupportingText>
                      )}
                    </div>
                  ),
                },
                {
                  key: "parents",
                  label: t("families.parents"),
                  render: (user) => {
                    const relatives = parentsFor(user.id);
                    return relatives.length ? (
                      <Stack>
                        {relatives.map((link) => {
                          const parent = model.byPerson.get(String(link.parent_id));
                          return (
                            <div key={String(link.parent_id)}>
                              <p>{parent ? rowLabel(parent) : t("families.unavailable")}</p>
                              {parent?.email && (
                                <SupportingText className="break-all">
                                  {parent.email}
                                </SupportingText>
                              )}
                              {parent?.phone && <SupportingText>{parent.phone}</SupportingText>}
                            </div>
                          );
                        })}
                      </Stack>
                    ) : (
                      <Badge kind="status">{t("families.unassigned")}</Badge>
                    );
                  },
                },
              ]}
              actions={
                model.canManage
                  ? (user) => (
                      <div className="page-actions">
                        <StudentDetailsButton
                          student={user.id}
                          accountId={user.messageAccountId}
                          username={user.username}
                          avatarUrl={user.avatar_url}
                          active={user.is_active}
                          name={rowLabel(user)}
                        />
                        {user.registryId && can("registry.manage") && !studentId && (
                          <NavigationLink href={registryHref(user.registryId)}>
                            {t("registry.navigation")}
                          </NavigationLink>
                        )}
                        <RowActions
                          label={rowLabel(user)}
                          actions={[
                            { label: t("familyAccess.open"), onClick: () => setAccessId(user.id) },
                            { label: t("families.edit"), onClick: () => model.edit(user.id) },
                          ]}
                        />
                      </div>
                    )
                  : undefined
              }
            />
          )}
          {!pending && !filtered.length && (
            <EmptyState
              title={t("families.noStudents")}
              action={
                !studentId && !model.focused && model.search ? (
                  <Button variant="secondary" onClick={() => model.setSearch("")}>
                    {t("classes.clearSearch")}
                  </Button>
                ) : undefined
              }
            />
          )}
        </>
      )}
      {selected && (
        <Dialog
          showCancel
          open
          title={moduleI18n.t("school:copy.label", {
            value0: t("families.parents"),
            value1: rowLabel(selected),
          })}
          description={t("families.selectionHint")}
          onClose={model.close}
          busy={save.isPending}
        >
          <Stack>
            {selected.recordCode && <PersonCode code={selected.recordCode} />}
            <ValueText>{t("families.selected", { count: model.selectedIds.length })}</ValueText>
            <Input
              type="search"
              label={t("families.parentSearch")}
              value={model.parentSearch}
              onChange={(event) => model.setParentSearch(event.target.value)}
            />
            <div
              ref={observeScrollEdges}
              className="ui-picker-options max-h-72 space-y-1 overflow-y-auto"
            >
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
                      <SupportingText as="span" className="block break-words">
                        {parent.email ?? parent.username}
                        {!parent.is_active ? ` (${t("families.inactive")})` : ""}
                      </SupportingText>
                    </span>
                  }
                />
              ))}
              {!model.parents.length && <p role="status">{t("families.noParents")}</p>}
            </div>
            {model.dirty &&
              (model.changes.length > familyLimit ? (
                <p role="alert">{t("families.limit", { limit: familyLimit })}</p>
              ) : model.preview.isError ? (
                <ErrorState error={model.preview.error} onRetry={model.preview.refetch} />
              ) : model.preview.isFetching ? (
                <LoadingState layout="inline" />
              ) : !model.ready ? (
                <p role="alert">{t("families.check")}</p>
              ) : (
                <Stack spacing="compact">
                  {model.preview.data?.changes.some((change) => change.operation === "link") && (
                    <ValueText tone="warning" role="alert">
                      {t("families.readWarning")}
                    </ValueText>
                  )}
                  {model.preview.data?.changes.map((change) => {
                    const parent = model.byPerson.get(change.parent_id);
                    const impact = model.preview.data?.impacts.find(
                      (item) =>
                        item.parent_id === change.parent_id &&
                        item.student_id === change.student_id,
                    );
                    return (
                      <div key={change.parent_id}>
                        <strong>
                          {t(change.operation === "link" ? "families.add" : "families.remove", {
                            name: parent ? rowLabel(parent) : t("families.parents"),
                          })}
                        </strong>
                        {impact && (
                          <p>
                            {t("families.impact", {
                              created_grants: impact.created_grants ?? 0,
                              retained_grants: impact.retained_grants,
                              revoked_grants: impact.revoked_grants,
                            })}
                          </p>
                        )}
                        {impact?.review_required && (
                          <ValueText tone="warning">{t("families.review")}</ValueText>
                        )}
                      </div>
                    );
                  })}
                  {!!model.preview.data?.revoked_grants && (
                    <ValueText tone="warning">
                      {t("families.revoked", { count: model.preview.data.revoked_grants })}
                    </ValueText>
                  )}
                </Stack>
              ))}
            {save.isError && <ErrorState error={save.error} onRetry={model.preview.refetch} />}
            <FormActions
              onSubmit={() => save.mutate()}
              onCancel={model.close}
              dirty={model.dirty}
              pending={save.isPending}
              disabled={!model.ready}
              submitTone={model.preview.data?.revoked_grants ? "danger" : undefined}
              submitLabel={t("families.save")}
            />
          </Stack>
        </Dialog>
      )}
    </Panel>
  );
}
