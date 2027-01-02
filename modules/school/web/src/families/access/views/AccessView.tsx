import type { AccessGrantRead } from "@bod/api-client";
import type { Row } from "@bod/core";

import {
  AsyncList,
  addDays,
  Badge,
  Button,
  Checkbox,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  PanelBoundary,
  queryContent,
  RecordRow,
  rowLabel,
  Stack,
  TextContent,
  usePagedRows,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { AuthorityEditor } from "../../../identity/components/AuthorityEditor";
import { familyAccessQueries } from "../api";
import { GrantEditor, RevokeGrantForm, StudentAccessForm } from "../components/AccessForms";

type FamilyAccessProps = {
  student: Row;
  users: Row[];
  parentIds: string[];
  onBack: () => void;
};

export function FamilyAccessView(props: FamilyAccessProps) {
  return <StudentAccessDialog key={String(props.student.id)} {...props} />;
}

function StudentAccessDialog({ student, users, parentIds, onBack }: FamilyAccessProps) {
  const { t } = useTranslation("school");

  const studentId = String(student.id);
  const context = useQuery(familyAccessQueries.student(studentId));
  const [reviewOnly, filter] = useState(false);
  const grants = usePagedRows(
    (offset) => familyAccessQueries.grants(studentId, offset, reviewOnly),
    20,
  );
  const [grantParent, setGrantParent] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<AccessGrantRead | null>(null);
  const [editContext, setEditContext] = useState(false);
  const names = useReferenceNames(["school_years"]);
  const parentName = (id: string) => {
    const user = users.find((user) => user.id === id);
    return user ? rowLabel(user) : t("familyAccess.unavailable");
  };
  const period = (from: string | null, to: string | null) =>
    from && to
      ? t("familyAccess.range", { from: dateLabel(from), to: dateLabel(addDays(to, -1)) })
      : from
        ? t("familyAccess.from", { date: dateLabel(from) })
        : to
          ? t("familyAccess.until", { date: dateLabel(addDays(to, -1)) })
          : t("familyAccess.allRecords");
  return (
    <Dialog
      showCancel
      open
      size="wide"
      title={rowLabel(student)}
      description={t("familyAccess.hint")}
      onClose={onBack}
    >
      <PanelBoundary>
        <Stack>
          <DetailSection
            title={t("familyAccess.adulthood")}
            actions={
              context.data && !context.isError ? (
                <Button variant="secondary" onClick={() => setEditContext(true)}>
                  {t("familyAccess.adulthood")}
                </Button>
              ) : undefined
            }
          >
            {context.isPending ? (
              <LoadingState />
            ) : context.isError ? (
              <ErrorState error={context.error} onRetry={() => context.refetch()} />
            ) : (
              <>
                <DetailList
                  layout="columns"
                  items={[
                    {
                      key: "date",
                      label: t("familyAccess.adulthoodDate"),
                      value: context.data.adulthood_on ? (
                        <DateText value={context.data.adulthood_on} />
                      ) : (
                        t("familyAccess.unknown")
                      ),
                    },
                  ]}
                />
                {context.data.source && (
                  <DetailList
                    items={[
                      {
                        key: "source",
                        label: t("familyAccess.adulthoodSource"),
                        value: <TextContent>{context.data.source}</TextContent>,
                      },
                    ]}
                  />
                )}
              </>
            )}
          </DetailSection>
          <DetailSection title={t("familyAccess.parents")}>
            {parentIds.length ? (
              <ul className="ui-plain-list">
                {parentIds.map((id) => {
                  const user = users.find((user) => user.id === id);
                  return (
                    <RecordRow
                      key={id}
                      title={parentName(id)}
                      actions={
                        <Button
                          variant="secondary"
                          disabled={!user || user.is_active === false}
                          onClick={() => setGrantParent(id)}
                        >
                          {t("familyAccess.create")}
                        </Button>
                      }
                    >
                      {user?.is_active === false && <p>{t("familyAccess.inactive")}</p>}
                    </RecordRow>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title={t("familyAccess.noParents")} />
            )}
          </DetailSection>
          <DetailSection title={t("familyAccess.grants")}>
            <p>{t("familyAccess.statusHint")}</p>
            <Checkbox
              label={t("correction.reviewOnly")}
              checked={reviewOnly}
              onChange={(event) => {
                filter(event.target.checked);
              }}
            />
            <AsyncList
              state={queryContent(grants)}
              onRetry={() => grants.refetch()}
              label={t("familyAccess.grants")}
              getKey={(row) => row.id}
              className="ui-plain-list"
              empty={<EmptyState title={t("familyAccess.empty")} />}
            >
              {(item) =>
                item.status === "loading" ? (
                  <RecordRow pending />
                ) : (
                  <RecordRow
                    title={parentName(item.data.parent_id)}
                    actions={
                      !item.data.revoked_at && (
                        <Button
                          variant="secondary"
                          tone="danger"
                          onClick={() => setRevoke(item.data)}
                        >
                          {t("familyAccess.revoke")}
                        </Button>
                      )
                    }
                  >
                    <AuthorityEditor grant={item.data} />
                    {item.data.review_required && <p role="status">{t("families.review")}</p>}
                    {!parentIds.includes(item.data.parent_id) && (
                      <p>{t("familyAccess.unlinked")}</p>
                    )}
                    <DetailList
                      layout="columns"
                      items={[
                        {
                          key: "state",
                          label: t("familyAccess.status"),
                          value: (
                            <Badge kind="status">
                              {t(
                                item.data.revoked_at
                                  ? "familyAccess.revoked"
                                  : "familyAccess.unrevoked",
                              )}
                            </Badge>
                          ),
                        },
                        {
                          key: "relationship",
                          label: t("familyAccess.relationship"),
                          value: t(
                            item.data.relationship === "parent"
                              ? "familyAccess.parent"
                              : item.data.relationship === "legal_guardian"
                                ? "familyAccess.guardian"
                                : item.data.relationship === "authorized_contact"
                                  ? "familyAccess.contact"
                                  : "familyAccess.unknownRelationship",
                          ),
                        },
                        {
                          key: "scope",
                          label: t("familyAccess.scope"),
                          value: t(
                            item.data.can_request_excuse
                              ? "familyAccess.excuse"
                              : item.data.can_read
                                ? "familyAccess.read"
                                : "familyAccess.noActions",
                          ),
                        },
                        {
                          key: "validity",
                          label: t("familyAccess.validity"),
                          value: period(item.data.access_from, item.data.access_until),
                        },
                        {
                          key: "records",
                          label: t("familyAccess.records"),
                          value: period(item.data.record_from, item.data.record_to),
                        },
                        {
                          key: "year",
                          label: t("familyAccess.year"),
                          value: item.data.school_year_id
                            ? (names.school_years?.[item.data.school_year_id] ??
                              t("student.unavailable"))
                            : t("familyAccess.allYears"),
                        },
                        {
                          key: "consent",
                          label: t("familyAccess.consentValue"),
                          value: t(
                            item.data.adult_consent ? "familyAccess.yes" : "familyAccess.no",
                          ),
                        },
                      ]}
                    />
                    <DetailList
                      items={[
                        {
                          key: "source",
                          label: t("familyAccess.source"),
                          value: (
                            <TextContent>
                              {item.data.legacy ? t("familyAccess.legacySource") : item.data.source}
                            </TextContent>
                          ),
                        },
                        ...(item.data.revoked_at
                          ? [
                              {
                                key: "revoked",
                                label: t("familyAccess.revocation"),
                                value: <DateText value={item.data.revoked_at} includeTime />,
                              },
                              {
                                key: "reason",
                                label: t("familyAccess.revokeReason"),
                                value: (
                                  <TextContent>
                                    {item.data.revocation_reason ?? t("student.noValue")}
                                  </TextContent>
                                ),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </RecordRow>
                )
              }
            </AsyncList>
            <LoadMore {...grants.continuation} />
          </DetailSection>
          {grantParent && (
            <GrantEditor
              student={studentId}
              parent={grantParent}
              parentName={parentName(grantParent)}
              onClose={() => {
                setGrantParent(null);
              }}
            />
          )}
          {revoke && (
            <RevokeGrantForm
              grant={revoke}
              parentName={parentName(revoke.parent_id)}
              onClose={() => setRevoke(null)}
            />
          )}
          {editContext && context.data && (
            <StudentAccessForm context={context.data} onClose={() => setEditContext(false)} />
          )}
        </Stack>
      </PanelBoundary>
    </Dialog>
  );
}
