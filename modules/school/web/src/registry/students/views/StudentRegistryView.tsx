import type { RegistryStudentRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  ContentColumns,
  clampPageOffset,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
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

import { StudentIdentityView } from "../../../administration/collections/views/StudentIdentityView";
import { CorrectionQueue } from "../../../identity/views/CorrectionQueue";
import { VerifyRecord } from "../../../identity/views/VerifyRecord";
import { PersonCode } from "../../../people/components/PersonCode";
import { StudentImport } from "../../../student-import/views/StudentImport";
import { personHref } from "../../../workspace/school-navigation";
import { linkStates, registryQueries } from "../../api";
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
      enabled: !record,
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
    type: "national_id" | "legal_name" | "number" | "name" | "account" | "repair";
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
  const reactivate = !!pending && issuing?.length === 1 && issuing[0]?.id === selected?.id;
  if (issuing && (canIssue || reactivate))
    return (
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
  if (editing?.type === "number" && editing.row.id === record)
    return <StudentIdentityView student={editing.row} close={() => setEditing(null)} />;
  if (editing?.type === "repair" && canRepair && editing.row.id === record)
    return <AccountRepair row={editing.row} onClose={() => setEditing(null)} />;
  if (editing?.type === "account" && canLink && editing.row.id === record)
    return <AccountLinkForm row={editing.row} onClose={() => setEditing(null)} />;
  if (record && (!selected || detail.isError))
    return (
      <Panel>
        <NavigationButton size="default" onClick={() => setRecord("")}>
          {t("registry.back")}
        </NavigationButton>
        {detail.isError ? (
          <ErrorState error={detail.error} onRetry={detail.refetch} />
        ) : (
          <LoadingState />
        )}
      </Panel>
    );
  if (selected)
    return (
      <div className="ui-stack">
        <Panel>
          <PanelHeader
            variant="page"
            title={[selected.first_name, selected.last_name].join(" ")}
            description={
              selected.record_code ? <PersonCode code={selected.record_code} /> : undefined
            }
            actions={
              <>
                <NavigationButton size="default" onClick={() => setRecord("")}>
                  {t("registry.back")}
                </NavigationButton>
                {selected.person_id && can("people.manage") && (
                  <NavigationLink href={personHref(selected.person_id)}>
                    {t("people.open")}
                  </NavigationLink>
                )}
              </>
            }
          />
        </Panel>
        <ContentColumns layout="paired">
          <div className="ui-stack">
            <Panel className="ui-stack">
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
                <RecordRow
                  title={t("correction.report")}
                  actions={
                    <Button
                      variant="secondary"
                      onClick={() => setEditing({ type: "number", row: selected })}
                    >
                      {t("identity.manage")}
                    </Button>
                  }
                >
                  {t("identity.scope")}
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
            <Panel className="ui-stack">
              <PanelHeader
                title={t("registry.account")}
                actions={
                  <>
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
                  </>
                }
              />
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
          </div>
          <div className="ui-stack">
            {can("school.manage") && (
              <Panel className="ui-stack">
                <Memberships
                  key={selected.id}
                  student={selected.id}
                  accountId={hasLinkConflict(selected) ? null : (selected.dm_user_id ?? null)}
                  person={selected.person_id}
                  name={[selected.first_name, selected.last_name].join(" ")}
                />
              </Panel>
            )}
            <Panel className="ui-stack">
              <PanelHeader
                title={t("registry.scope")}
                actions={
                  <NavigationLink
                    href={`/app/school?schoolArea=administration&adminSection=history&registryStudent=${encodeURIComponent(selected.id)}`}
                  >
                    {t("admin.studyHistory")}
                  </NavigationLink>
                }
              />
              <DetailList
                layout="columns"
                items={[
                  {
                    key: "date",
                    label: t("admin.referenceDate"),
                    value: selected.registration_reference_date ? (
                      <DateText value={selected.registration_reference_date} />
                    ) : (
                      t("student.noValue")
                    ),
                  },
                  {
                    key: "validation",
                    label: t("registry.check"),
                    value: selected.registration_complete
                      ? t("registry.valid")
                      : selected.registration_error_count == null
                        ? t("registry.noRecord")
                        : t("registry.errorCount", { count: selected.registration_error_count }),
                  },
                ]}
              />
              <p>{t("registry.scopeHint")}</p>
            </Panel>
          </div>
        </ContentColumns>
        {can("school.identity.verify") && (
          <CorrectionQueue key={selected.id} student={selected.id} />
        )}
      </div>
    );
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          variant="page"
          title={t("registry.title")}
          description={t("registry.hint")}
          actions={
            <>
              {can("school.manage") && can("people.manage") && <StudentImport registry />}
              <Button variant="secondary" onClick={() => setImporting(true)}>
                {t("registry.import")}
              </Button>
              <Button disabled={!query.isSuccess} onClick={() => setCreating(true)}>
                {t("registry.create")}
              </Button>
            </>
          }
        />
        <div className="ui-stack">
          <PanelToolbar>
            <Input
              type="search"
              label={t("registry.search")}
              fieldWidth="standard"
              maxLength={150}
              value={search}
              onChange={(e) => {
                setBatch([]);
                setSearch(e.target.value, { registryOffset: "" }, { replace: true });
              }}
            />
            <ChoiceGroup
              label={t("registry.accountStatus")}
              variant="filter"
              stretch={false}
              value={state}
              onChange={(value) => {
                setBatch([]);
                setFilter(value, { registryOffset: "" });
              }}
              options={[
                {
                  value: "all",
                  label: t("registry.all", {
                    count: query.data?.totals.size
                      ? linkStates.reduce((n, key) => n + total(key), 0)
                      : matches.length,
                  }),
                },
                ...linkStates.map((key) => ({
                  value: key,
                  label: t(`correction.links.${key}`, { count: total(key) }),
                })),
                { value: "different", label: t("correction.attention") },
              ]}
            />
          </PanelToolbar>
          {state === "missing" && canIssue && !!visible.length && (
            <div className="page-actions">
              <Button
                variant="secondary"
                onClick={() =>
                  setBatch(
                    batch.length
                      ? []
                      : unlinked
                          .filter((row) => row.person_id)
                          .slice(0, 500)
                          .map((row) => row.id),
                  )
                }
              >
                {t(batch.length ? "registry.clear" : "registry.selectAll", {
                  count: Math.min(500, unlinked.filter((row) => row.person_id).length),
                })}
              </Button>
              <Button disabled={!candidates.length} onClick={() => setIssuing(candidates)}>
                {t("registry.issueSelected", { count: candidates.length })}
              </Button>
            </div>
          )}
          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={query.refetch} />
          ) : !visible.length ? (
            <EmptyState
              title={t(search || filter !== "all" ? "registry.noMatch" : "registry.empty")}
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
                            !canIssueStudentAccount(row) || (!checked && batch.length >= 500)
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
        </div>
      </Panel>
      {importing && <ReconcileStudents onClose={() => setImporting(false)} />}
    </div>
  );
}
