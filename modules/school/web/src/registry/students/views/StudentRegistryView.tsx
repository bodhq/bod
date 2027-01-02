import type { RegistryStudentRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ContentColumns,
  CreateButton,
  clampPageOffset,
  Dialog,
  EmptyState,
  ErrorState,
  GroupCheckbox,
  Input,
  LoadingState,
  LoadMore,
  MoreRows,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Select,
  SelectionBar,
  Stack,
  useAccountIdentity,
  usePageSeries,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CorrectionQueue } from "../../../identity/views/CorrectionQueue";
import { VerifyRecord } from "../../../identity/views/VerifyRecord";
import { schoolLimits as limits } from "../../../limits";
import { PersonCode } from "../../../people/components/PersonCode";
import { StudentImport } from "../../../student-import/views/StudentImport";
import { personHref } from "../../../workspace/school-navigation";
import { accountIssueLimit, linkStates, registryQueries } from "../../api";
import { ReconcileStudents } from "../../reconciliation/components/ReconcileStudents";
import { AccountLinkForm } from "../components/AccountLinkForm";
import { AccountRepair } from "../components/AccountRepair";
import { IssueAccounts } from "../components/IssueAccounts";
import { Memberships } from "../components/Memberships";
import { StudentForm } from "../components/StudentForm";
import {
  canIssueStudentAccount,
  hasLinkConflict,
  needsReview,
  studentAccountLabel,
  unconfirmedAccount,
} from "../identity";

export function StudentRegistryView() {
  const { t } = useTranslation("school");
  const can = usePermissions();

  const [record, setRecord] = useQueryValue("record");

  const detail = useQuery(registryQueries.student(record));
  const [search, setSearch] = useQueryValue("registrySearch");
  const [page, setPage] = useQueryValue("registryOffset");
  const [filter, setFilter] = useQueryValue("registryFilter", "all");
  const state = filter === "unlinked" ? "missing" : filter;
  const offset = Math.max(0, Number(page) || 0);
  const local = state === "different" || state === "missing";
  const query = usePageSeries(
    (offset) => ({
      ...registryQueries.links(search.trim(), state, offset),
      enabled: true,
    }),
    {
      size: local ? Infinity : 30,
      count: (p) => p.rows.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], rows: pages.flatMap((p) => p.rows) }),
    },
  );
  const [batch, setBatch] = useState<string[]>([]);
  const [issuing, setIssuing] = useState<RegistryStudentRead[] | null>(null);
  const canIssue = can("accounts.issue") && (can("accounts.roles.assign") || can("roles.manage"));

  const [editing, setEditing] = useState<{
    type: "national_id" | "legal_name" | "name" | "account" | "repair";
    row: RegistryStudentRead;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const selected = record ? detail.data : undefined;
  const pending =
    selected?.account_status === "pending" &&
    !hasLinkConflict(selected) &&
    !!selected.person_id &&
    can("accounts.issue");
  const account = useAccountIdentity(pending ? (selected?.account_id ?? "") : "");
  const available = selected?.available_actions ?? [];
  const canRepair =
    available.includes("repair") &&
    can("registry.manage") &&
    can("people.manage") &&
    can("school.manage") &&
    can("users.manage") &&
    can("roles.manage");
  const canLink = available.includes("confirm") || available.includes("unlink");
  const matches = query.data?.rows ?? [];
  const unlinked = matches.filter(canIssueStudentAccount);
  const different = matches.filter(needsReview);
  const visible = filter === "different" ? different : matches;
  const total = (key: string) =>
    query.data?.totals.get(key) ?? matches.filter((row) => row.link_state === key).length;
  const candidates = unlinked.filter((row) => batch.includes(row.id));
  const allSelected = unlinked.length > 0 && candidates.length === unlinked.length;
  const reactivate = !!pending && issuing?.length === 1 && issuing[0]?.id === selected?.id;
  const accounts = issuing && (canIssue || reactivate) && (
    <IssueAccounts
      reactivate={reactivate}
      recipients={issuing.flatMap((row) =>
        row.person_id
          ? [
              {
                person_id: row.person_id,
                first_name: row.first_name,
                last_name: row.last_name,
                username: reactivate ? account?.username : undefined,
              },
            ]
          : [],
      )}
      onClose={() => {
        setIssuing(null);
        setBatch([]);
      }}
    />
  );
  const start = local ? clampPageOffset(offset, visible.length, 30) : offset;
  const rows = local ? visible.slice(0, start + 30) : visible;
  const saved = (row: RegistryStudentRead) => {
    setBatch([]);
    setCreating(false);
    setEditing(null);
    setRecord(row.id);
  };
  const editor = () => {
    if (creating || editing?.type === "name")
      return (
        <StudentForm
          row={editing?.row}
          onOpen={(id) => {
            setCreating(false);
            setRecord(id);
          }}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={saved}
        />
      );
    if (
      (editing?.type === "legal_name" || editing?.type === "national_id") &&
      can("school.identity.verify") &&
      record === editing.row.id
    )
      return (
        <VerifyRecord
          student={record}
          name={[editing.row.first_name, editing.row.last_name].join(" ")}
          field={editing.type}
          close={() => setEditing(null)}
        />
      );
    if (editing?.type === "repair" && canRepair && editing.row.id === record)
      return <AccountRepair row={editing.row} onClose={() => setEditing(null)} />;
    if (editing?.type === "account" && canLink && editing.row.id === record)
      return <AccountLinkForm row={editing.row} onClose={() => setEditing(null)} />;
    return null;
  };
  const profile =
    record && (!selected || detail.isError) ? (
      <Dialog
        showCancel
        open
        size="workspace"
        title={t("identity.details")}
        onClose={() => setRecord("")}
      >
        {detail.isError ? (
          <ErrorState error={detail.error} onRetry={detail.refetch} />
        ) : (
          <LoadingState />
        )}
      </Dialog>
    ) : selected ? (
      <Dialog
        showCancel
        open
        size="workspace"
        title={[selected.first_name, selected.last_name].join(" ")}
        onClose={() => setRecord("")}
      >
        <Stack>
          <Panel>
            <PanelHeader
              title={t("identity.details")}
              description={
                selected.record_code ? <PersonCode code={selected.record_code} /> : undefined
              }
              actions={
                selected.person_id &&
                can("people.manage") && (
                  <NavigationLink href={personHref(selected.person_id)}>
                    {t("people.open")}
                  </NavigationLink>
                )
              }
            />
          </Panel>
          <ContentColumns layout="paired">
            <Stack>
              <Panel stack>
                <PanelHeader title={t("identity.details")} />
                <ul className="ui-plain-list">
                  <RecordRow
                    title={t("identity.name")}
                    actions={
                      <Button
                        variant="secondary"
                        disabled={!selected.revision}
                        onClick={() => setEditing({ type: "name", row: selected })}
                      >
                        {t("registry.correct")}
                      </Button>
                    }
                  >
                    {[selected.first_name, selected.last_name].join(" ")}
                  </RecordRow>
                  {can("school.identity.verify") &&
                    (["national_id", "legal_name"] as const).map((field) => (
                      <RecordRow
                        key={field}
                        title={t(`correction.${field}`)}
                        actions={
                          <Button
                            variant="secondary"
                            onClick={() => setEditing({ type: field, row: selected })}
                          >
                            {t("correction.verify")}
                          </Button>
                        }
                      />
                    ))}
                </ul>
              </Panel>
              <Panel stack>
                <PanelHeader title={t("registry.account")} />
                <PanelToolbar>
                  {canIssue && canIssueStudentAccount(selected) && (
                    <Button onClick={() => setIssuing([selected])}>{t("registry.issue")}</Button>
                  )}
                  {pending && (
                    <Button onClick={() => setIssuing([selected])}>
                      {t("correction.reissue")}
                    </Button>
                  )}
                  {canRepair && (
                    <Button
                      variant="secondary"
                      onClick={() => setEditing({ type: "repair", row: selected })}
                    >
                      {t("repair.title")}
                    </Button>
                  )}
                  {canLink && (
                    <Button
                      variant="secondary"
                      tone={selected.linked_user_id ? "danger" : undefined}
                      disabled={!selected.revision}
                      onClick={() => setEditing({ type: "account", row: selected })}
                    >
                      {t(
                        selected.linked_user_id
                          ? "registry.unlink"
                          : selected.account_id
                            ? "registry.restoreLink"
                            : "registry.link",
                      )}
                    </Button>
                  )}
                </PanelToolbar>
                <ValueText>{t(studentAccountLabel(selected))}</ValueText>
                {hasLinkConflict(selected) && <p role="alert">{t("registry.conflictHint")}</p>}
                {!selected.person_id && <p role="alert">{t("registry.noPerson")}</p>}
                {unconfirmedAccount(selected) && selected.account_id && (
                  <p>{t("registry.restoreHint")}</p>
                )}
                {selected.account_name_status === "differs" && (
                  <p>
                    {t("registry.accountName")} {selected.account_first_name}{" "}
                    {selected.account_last_name}
                  </p>
                )}
              </Panel>
            </Stack>
            <Stack>
              {can("school.manage") && (
                <Panel stack>
                  <Memberships
                    key={selected.id}
                    student={selected.id}
                    accountId={hasLinkConflict(selected) ? null : (selected.dm_user_id ?? null)}
                    person={selected.person_id}
                    name={[selected.first_name, selected.last_name].join(" ")}
                  />
                </Panel>
              )}
              <NavigationLink
                href={`/app/school?schoolArea=administration&adminSection=history&registryStudent=${encodeURIComponent(selected.id)}`}
              >
                {t("admin.studyHistory")}
              </NavigationLink>
            </Stack>
          </ContentColumns>
          {can("school.identity.verify") && (
            <CorrectionQueue key={selected.id} student={selected.id} />
          )}
        </Stack>
      </Dialog>
    ) : null;
  return (
    <Stack>
      <Panel>
        <PanelHeader variant="page" title={t("registry.title")} description={t("registry.hint")} />
        <Stack>
          <PanelToolbar
            align="end"
            actions={
              <>
                {can("school.manage") && can("people.manage") && <StudentImport registry />}
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  {t("registry.import")}
                </Button>
                <CreateButton disabled={!query.isSuccess} onClick={() => setCreating(true)}>
                  {t("registry.create")}
                </CreateButton>
              </>
            }
          >
            <Input
              type="search"
              label={t("registry.search")}
              maxLength={limits.studentSearch}
              value={search}
              onChange={(e) => {
                setBatch([]);
                setSearch(e.target.value, { registryOffset: "" }, { replace: true });
              }}
            />

            <Select
              label={t("registry.accountStatus")}
              value={state}
              onValueChange={(value) => {
                setBatch([]);
                setFilter(value, { registryOffset: "" });
              }}
            >
              <option value="all">
                {t("registry.all", {
                  count: query.data?.totals.size
                    ? linkStates.reduce((n, key) => n + total(key), 0)
                    : matches.length,
                })}
              </option>
              {linkStates.map((key) => (
                <option key={key} value={key}>
                  {t(`correction.links.${key}`, { count: total(key) })}
                </option>
              ))}
              <option value="different">{t("correction.attention")}</option>
            </Select>
          </PanelToolbar>
          {state === "missing" && canIssue && !!visible.length && (
            <SelectionBar
              scope={
                <GroupCheckbox
                  checked={allSelected}
                  some={candidates.length > 0}
                  disabled={!unlinked.length || unlinked.length > accountIssueLimit}
                  label={t("registry.selectAll", { count: unlinked.length })}
                  onChange={() => setBatch(allSelected ? [] : unlinked.map((row) => row.id))}
                />
              }
              summary={t("registry.selectedCount", { count: candidates.length })}
              clearLabel={t("registry.clear")}
              onClear={batch.length ? () => setBatch([]) : undefined}
            >
              <Button disabled={!candidates.length} onClick={() => setIssuing(candidates)}>
                {t("registry.issueSelected")}
              </Button>
            </SelectionBar>
          )}
          {state === "missing" && canIssue && unlinked.length > accountIssueLimit && (
            <p role="status">{t("registry.batchLimit", { limit: accountIssueLimit })}</p>
          )}
          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={query.refetch} />
          ) : !visible.length ? (
            <EmptyState
              title={t(search || filter !== "all" ? "registry.noMatch" : "registry.empty")}
              action={
                search || filter !== "all" ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setBatch([]);
                      setFilter("all", { registrySearch: "", registryOffset: "" });
                    }}
                  >
                    {t("registry.clearFilters")}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="ui-plain-list">
              {rows.map((row) => {
                const name = [row.first_name, row.last_name].join(" ");
                const checked = batch.includes(row.id);
                return (
                  <RecordRow
                    key={row.id}
                    title={
                      state === "missing" && canIssue ? (
                        <Checkbox
                          label={name}
                          checked={checked}
                          disabled={
                            !canIssueStudentAccount(row) ||
                            (!checked && batch.length >= accountIssueLimit)
                          }
                          onChange={(event) =>
                            setBatch(
                              event.target.checked
                                ? [...batch, row.id]
                                : batch.filter((id) => id !== row.id),
                            )
                          }
                        />
                      ) : (
                        name
                      )
                    }
                    actions={
                      <NavigationButton size="default" onClick={() => setRecord(row.id)}>
                        {t("registry.open")}
                      </NavigationButton>
                    }
                  >
                    <ValueGroup>
                      {row.record_code && <PersonCode code={row.record_code} />}
                      {state !== "missing" && <ValueText>{t(studentAccountLabel(row))}</ValueText>}
                    </ValueGroup>
                  </RecordRow>
                );
              })}
            </ul>
          )}
          {local ? (
            <MoreRows
              offset={start}
              total={visible.length}
              pageSize={30}
              onChange={(value) => setPage(String(value), {}, { replace: true })}
            />
          ) : (
            <LoadMore {...query.continuation} />
          )}
        </Stack>
      </Panel>
      {profile}
      {editor()}
      {accounts}
      {importing && <ReconcileStudents onClose={() => setImporting(false)} />}
    </Stack>
  );
}
