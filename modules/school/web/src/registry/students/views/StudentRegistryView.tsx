import type { RegistryStudentRead } from "@bod/api-client";

import {
  Button,
  ButtonLink,
  Checkbox,
  ChoiceGroup,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  searchText,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { PersonCode } from "../../../people/components/PersonCode";
import { StudentImport } from "../../../student-import/views/StudentImport";
import { personHref } from "../../../workspace/school-navigation";
import { registryQueries } from "../../api";
import { ReconcileStudents } from "../../reconciliation/components/ReconcileStudents";
import { AccountLinkForm } from "../components/AccountLinkForm";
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
  const query = useQuery(registryQueries.students(true));
  const [record, setRecord] = useQueryValue("record");
  const [search, setSearch] = useQueryValue("registrySearch");
  const [page, setPage] = useQueryValue("registryOffset");
  const [filter, setFilter] = useQueryValue("registryFilter", "all");
  const [batch, setBatch] = useState<string[]>([]);
  const [issuing, setIssuing] = useState<RegistryStudentRead[] | null>(null);
  const canIssue = can("accounts.issue") && (can("accounts.roles.assign") || can("roles.manage"));
  const offset = Math.max(0, Number(page) || 0);
  const [editing, setEditing] = useState<{
    type: "name" | "account";
    row: RegistryStudentRead;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const selected = query.data?.find((row) => row.id === record);
  const check = useQuery({
    ...registryQueries.students(false, selected?.record_code ?? ""),
    enabled: !!selected && !!selected.reporting_record_count,
  });
  const report = check.data?.find((row) => row.id === record) ?? selected;
  const accountVisible = can("accounts.issue") || can("users.manage");
  const term = searchText(search);
  const matches = (query.data ?? []).filter((row) =>
    searchText([row.first_name, row.last_name, row.record_code].join(" ")).includes(term),
  );
  const unlinked = matches.filter((row) =>
    accountVisible ? canIssueStudentAccount(row) : !row.linked_user_id && !needsReview(row),
  );
  const different = matches.filter(needsReview);
  const visible = filter === "unlinked" ? unlinked : filter === "different" ? different : matches;
  const candidates = unlinked.filter(
    (row) => canIssueStudentAccount(row) && batch.includes(row.id),
  );
  if (issuing && canIssue)
    return (
      <IssueAccounts
        recipients={issuing.flatMap((row) =>
          row.person_id
            ? [{ person_id: row.person_id, first_name: row.first_name, last_name: row.last_name }]
            : [],
        )}
        onClose={() => {
          setIssuing(null);
          setBatch([]);
        }}
      />
    );
  const start = Math.min(offset, Math.max(0, Math.floor((visible.length - 1) / 30) * 30));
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
        existing={query.data ?? []}
        onOpen={saved}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={saved}
      />
    );
  if (editing?.type === "account")
    return <AccountLinkForm row={editing.row} onClose={() => setEditing(null)} />;
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={
            selected ? [selected.first_name, selected.last_name].join(" ") : t("registry.title")
          }
          description={selected ? undefined : t("registry.hint")}
          actions={
            selected ? (
              <>
                <Button variant="secondary" onClick={() => setRecord("")}>
                  {t("registry.back")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={!selected.revision}
                  onClick={() => setEditing({ type: "name", row: selected })}
                >
                  {t("registry.correct")}
                </Button>
              </>
            ) : (
              <>
                {can("school.manage") && can("people.manage") && <StudentImport registry />}
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  {t("registry.import")}
                </Button>
                <Button disabled={!query.isSuccess} onClick={() => setCreating(true)}>
                  {t("registry.create")}
                </Button>
              </>
            )
          }
        />
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : selected ? (
          <div className="ui-stack">
            <ValueGroup>
              {selected.record_code && <PersonCode code={selected.record_code} />}
              {selected.person_id && can("people.manage") && (
                <ButtonLink variant="secondary" size="sm" href={personHref(selected.person_id)}>
                  {t("people.open")}
                </ButtonLink>
              )}
            </ValueGroup>
            <Memberships
              key={selected.id}
              student={selected.id}
              accountId={hasLinkConflict(selected) ? null : (selected.dm_user_id ?? null)}
              person={selected.person_id}
              name={[selected.first_name, selected.last_name].join(" ")}
            />
            <DetailSection
              title={t("registry.account")}
              actions={
                <>
                  {canIssue && canIssueStudentAccount(selected) && (
                    <Button onClick={() => setIssuing([selected])}>{t("registry.issue")}</Button>
                  )}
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
                </>
              }
            >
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
            </DetailSection>
            <DetailSection
              title={t("registry.scope")}
              actions={
                <ButtonLink
                  variant="secondary"
                  href={`/app/school?schoolArea=administration&adminSection=history&registryStudent=${encodeURIComponent(selected.id)}`}
                >
                  {t("admin.studyHistory")}
                </ButtonLink>
              }
            >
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
                    value: check.isError ? (
                      <ErrorState error={check.error} onRetry={check.refetch} />
                    ) : selected.reporting_record_count && check.isPending ? (
                      <LoadingState layout="inline" />
                    ) : report?.registration_complete ? (
                      t("registry.valid")
                    ) : report?.registration_error_count == null ? (
                      t("registry.noRecord")
                    ) : (
                      t("registry.errorCount", { count: report?.registration_error_count })
                    ),
                  },
                ]}
              />
              <p>{t("registry.scopeHint")}</p>
            </DetailSection>
          </div>
        ) : (
          <div className="ui-stack">
            <PanelToolbar>
              <Input
                type="search"
                label={t("registry.search")}
                fieldWidth="standard"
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
                value={filter}
                onChange={(value) => {
                  setBatch([]);
                  setFilter(value, { registryOffset: "" });
                }}
                options={[
                  { value: "all", label: t("registry.all", { count: matches.length }) },
                  {
                    value: "unlinked",
                    label: t(accountVisible ? "registry.missingFilter" : "registry.without", {
                      count: unlinked.length,
                    }),
                  },
                  {
                    value: "different",
                    label: t("registry.reviewLinks", { count: different.length }),
                  },
                ]}
              />
            </PanelToolbar>
            {filter === "unlinked" && canIssue && !!visible.length && (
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
            {!visible.length ? (
              <EmptyState
                title={t(search || filter !== "all" ? "registry.noMatch" : "registry.empty")}
              />
            ) : (
              <ul className="ui-plain-list">
                {visible.slice(start, start + 30).map((row) => {
                  const name = [row.first_name, row.last_name].join(" ");
                  const checked = batch.includes(row.id);
                  return (
                    <RecordRow
                      key={row.id}
                      title={
                        filter === "unlinked" && canIssue ? (
                          <Checkbox
                            label={name}
                            checked={checked}
                            disabled={!row.person_id || (!checked && batch.length >= 500)}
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
                        <Button variant="secondary" onClick={() => setRecord(row.id)}>
                          {t("registry.open")}
                        </Button>
                      }
                    >
                      <ValueGroup>
                        {row.record_code && <PersonCode code={row.record_code} />}
                        {filter !== "unlinked" && (
                          <ValueText>{t(studentAccountLabel(row))}</ValueText>
                        )}
                      </ValueGroup>
                    </RecordRow>
                  );
                })}
              </ul>
            )}
            <Pagination
              offset={start}
              pageSize={30}
              count={visible.slice(start, start + 30).length}
              total={visible.length}
              onChange={(value) => setPage(String(value))}
            />
          </div>
        )}
      </Panel>
      {importing && <ReconcileStudents onClose={() => setImporting(false)} />}
    </div>
  );
}
