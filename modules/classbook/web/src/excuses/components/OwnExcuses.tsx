import {
  Button,
  ChoiceGroup,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  NavigationButton,
  Panel,
  PanelHeader,
  RowActions,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { ChildPicker } from "@bod/school";
import { useState } from "react";

import { AbsenceNoticeForm } from "../../notices/components/AbsenceNoticeForm";
import { useOwnExcuses } from "../hooks/useOwnExcuses";
import { ExcuseDetails } from "./ExcuseDetails";
import { ExcuseRequestLoading, ExcuseRequestRow } from "./ExcuseRequestRow";

export function OwnExcuses() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [notice, setNotice] = useState(false);
  const {
    ready,
    hasRequests,
    confirm,
    query,
    parent,
    children,
    student,
    setStudent,
    status,
    setStatus,
    detail,
    setDetail,
    withdraw,
    canWithdraw,
    requests,
    name,
  } = useOwnExcuses();
  const [, setView] = useQueryValue("view");
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("excuses.title")}
          description={t("excuses.historyDescription")}
          actions={
            ready && (
              <div className="page-actions">
                {can("attendance.request") && (
                  <Button variant="secondary" onClick={() => setNotice(true)}>
                    {t("notice.create")}
                  </Button>
                )}
                {can("classbook.read") && can("attendance.request") ? (
                  <Button
                    onClick={() => setView("attendance", { student, request: "", absenceDay: "" })}
                  >
                    {t("excuses.newTitle")}
                  </Button>
                ) : null}
              </div>
            )
          }
        />
        <div className="ui-form-grid" data-layout="filters">
          {parent && <ChildPicker value={student} query={children} onChange={setStudent} all />}
          {ready && (
            <ChoiceGroup
              variant="filter"
              label={t("filters.requestStatus")}
              value={status}
              onChange={setStatus}
              options={[
                { value: "", label: t("filters.allRequests") },
                { value: "open", label: t("filters.openRequests") },
                { value: "closed", label: t("filters.closedRequests") },
                { value: "withdrawn", label: t("filters.withdrawnRequests") },
              ]}
            />
          )}
        </div>
        {withdraw.isError && (
          <ErrorState
            title={moduleI18n.t("classbook:copy.couldNotWithdrawTheRequest")}
            error={withdraw.error}
          />
        )}
        {!ready ? null : query.isPending ? (
          <LoadingState
            placeholder={
              <ul className="ui-plain-list">
                <ExcuseRequestLoading reasonAsTitle />
                <ExcuseRequestLoading reasonAsTitle />
                <ExcuseRequestLoading reasonAsTitle />
              </ul>
            }
          />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !requests.length ? (
          <EmptyState
            title={
              hasRequests
                ? moduleI18n.t("classbook:copy.noExcuseRequestsMatchTheSelection")
                : moduleI18n.t("classbook:copy.youHaveNoRequestsYet")
            }
            description={
              hasRequests
                ? moduleI18n.t("classbook:copy.tryShowingAllRequestStatuses")
                : t("excuses.emptyDescription")
            }
            action={
              hasRequests && status ? (
                <NavigationButton size="default" onClick={() => setStatus("")}>
                  {moduleI18n.t("classbook:copy.showAllStatuses")}
                </NavigationButton>
              ) : undefined
            }
          />
        ) : (
          <ul
            className="ui-plain-list"
            aria-label={moduleI18n.t("classbook:copy.myExcuseRequests")}
          >
            {requests.map((item) => (
              <ExcuseRequestRow
                key={item.id}
                request={item}
                studentName={name(item.student_id)}
                reasonAsTitle
                showStudent={parent}
                actions={
                  <RowActions
                    label={item.reason ?? moduleI18n.t("classbook:copy.requestDetails")}
                    primary={{
                      label: moduleI18n.t("classbook:copy.requestDetails"),
                      onClick: () => setDetail(item.id),
                    }}
                    actions={
                      canWithdraw(item)
                        ? [
                            {
                              label: moduleI18n.t("classbook:copy.withdrawRequest"),
                              tone: "danger",
                              disabled: withdraw.isPending,
                              isLoading: withdraw.isPending && withdraw.variables === item.id,
                              onClick: () =>
                                confirm({
                                  title: moduleI18n.t("classbook:copy.withdrawRequest2"),
                                  description: moduleI18n.t(
                                    "classbook:copy.theRequestClosesWithoutAFurtherDecision",
                                  ),
                                  confirmLabel: moduleI18n.t("classbook:copy.withdrawRequest"),
                                  destructive: true,
                                  onConfirm: () => withdraw.mutateAsync(item.id),
                                }),
                            },
                          ]
                        : []
                    }
                  />
                }
              />
            ))}
          </ul>
        )}
      </Panel>
      {notice && ready && (
        <AbsenceNoticeForm
          studentId={student}
          onClose={() => setNotice(false)}
          onCreated={(id, student) => setDetail(id, { student, absenceDay: "" })}
        />
      )}
      <Dialog
        open={!!detail}
        onClose={() => setDetail("")}
        title={t("excuses.detailsTitle")}
        initialFocus="title"
        cancelLabel={moduleI18n.t("classbook:copy.close")}
        showCancel
      >
        {detail && <ExcuseDetails id={detail} />}
      </Dialog>
    </section>
  );
}
