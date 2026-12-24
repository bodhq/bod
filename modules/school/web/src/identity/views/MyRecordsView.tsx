import type { CorrectionRead, FieldRead, MyRecord } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ContentColumns,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { records } from "../api";
import {
  CommandError,
  complete,
  emptyValue,
  isOpen,
  RecordSummary,
  RequestSummary,
  ValueEditor,
} from "../components/RecordFields";
import { useIdentityCommand } from "../hooks/useIdentityCommand";

export function MyRecordsView() {
  const { t } = useTranslation("school");
  const mine = useQuery(records.mine());
  const [id, choose] = useState("");
  const selected = mine.data?.find((row) => row.id === id) ?? mine.data?.[0];
  return (
    <ModuleLayout title={t("correction.mine")}>
      <div className="ui-stack">
        <Panel className="ui-stack">
          <PanelHeader
            variant="page"
            title={t("correction.mine")}
            description={t("correction.intro")}
          />
          {mine.isPending ? (
            <LoadingState />
          ) : mine.isError ? (
            <ErrorState error={mine.error} onRetry={mine.refetch} />
          ) : !selected ? (
            <EmptyState title={t("correction.contact")} />
          ) : mine.data.length === 1 ? (
            <strong>
              {selected.first_name} {selected.last_name}
            </strong>
          ) : (
            <Select label={t("correction.student")} value={selected.id} onValueChange={choose}>
              {mine.data.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.first_name} {row.last_name}
                </option>
              ))}
            </Select>
          )}
        </Panel>
        {selected && !mine.isError && <PersonalRecord key={selected.id} student={selected} />}
      </div>
    </ModuleLayout>
  );
}
function PersonalRecord({ student }: { student: MyRecord }) {
  const { t } = useTranslation("school");
  const fields = useQuery(records.fields(student.id));
  const history = useQuery(records.requests(student.id));
  const [notice, setNotice] = useState(false);
  if (fields.isError || history.isError)
    return (
      <Panel>
        <ErrorState
          error={fields.error ?? history.error}
          onRetry={() => {
            void fields.refetch();
            void history.refetch();
          }}
        />
      </Panel>
    );
  if (!fields.data || !history.data)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  return (
    <>
      {notice && (
        <Panel>
          <p role="status">{t("correction.saved")}</p>
        </Panel>
      )}
      <ContentColumns layout="paired">
        {fields.data.map((record) => {
          const open = history.data.filter((req) => req.field === record.field && isOpen(req));
          return (
            <Panel className="ui-stack" key={record.field}>
              <PanelHeader title={t(`correction.${record.field}`)} />
              <RecordSummary record={record} />
              {open.length
                ? open.map((item) => (
                    <div key={item.id} className="ui-stack">
                      <RequestSummary item={item} />
                      <ReportForm
                        key={item.revision}
                        student={student.id}
                        record={record}
                        item={item}
                        notify={setNotice}
                      />
                    </div>
                  ))
                : record.can_report && (
                    <ReportForm
                      key={record.revision}
                      student={student.id}
                      record={record}
                      notify={setNotice}
                    />
                  )}
            </Panel>
          );
        })}
      </ContentColumns>
      {history.data.some((item) => !isOpen(item)) && (
        <Panel>
          <PanelHeader title={t("correction.history")} />
          <ul className="ui-plain-list">
            {history.data
              .filter((item) => !isOpen(item))
              .map((item) => (
                <RecordRow key={item.id} title={t(`correction.${item.field}`)}>
                  <RequestSummary item={item} />
                </RecordRow>
              ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
function ReportForm({
  student,
  record,
  item,
  notify,
}: {
  student: string;
  record: FieldRead;
  item?: CorrectionRead;
  notify: (value: boolean) => void;
}) {
  const { t } = useTranslation("school");
  const command = useIdentityCommand();
  const [mode, edit] = useState<"report" | "withdraw" | null>(null);
  const [propose, toggle] = useState(false);
  const [data, set] = useState(() => emptyValue(record.field));
  const close = () => {
    edit(null);
    toggle(false);
    set(emptyValue(record.field));
    command.reset();
  };
  if (!mode)
    return (
      <div className="page-actions">
        {(!item || item.status === "needs_information") && (
          <Button
            variant="secondary"
            onClick={() => {
              notify(false);
              edit("report");
            }}
          >
            {t(item ? "correction.supplement" : "correction.request")}
          </Button>
        )}
        {item && (
          <Button
            variant="secondary"
            onClick={() => {
              notify(false);
              edit("withdraw");
            }}
          >
            {t("correction.withdraw")}
          </Button>
        )}
      </div>
    );
  const withdrawing = mode === "withdraw";
  const proposal = !withdrawing && record.can_propose && propose ? data : undefined;
  const send = () => {
    const done = () => {
      close();
      notify(true);
    };
    if (item)
      command.send(
        {
          expected_revision: item.revision,
          action: withdrawing ? ("withdraw" as const) : ("supplement" as const),
          proposal,
        },
        (body) => records.respond(item.id, body),
        done,
      );
    else
      command.send(
        { expected_revision: record.revision, field: record.field, proposal },
        (body) => records.submit(student, body),
        done,
      );
  };
  return (
    <>
      <p>{t(withdrawing ? "correction.withdrawHint" : "correction.documents")}</p>
      {!withdrawing && record.can_propose && (
        <>
          <Checkbox
            label={t("correction.offer")}
            checked={propose}
            onChange={(e) => toggle(e.target.checked)}
          />
          {propose && <ValueEditor field={record.field} value={data} onChange={set} />}
        </>
      )}
      <CommandError error={command.error} />
      <div className="page-actions">
        <Button variant="secondary" disabled={command.isPending} onClick={close}>
          {t("correction.cancel")}
        </Button>
        <Button
          tone={withdrawing ? "danger" : undefined}
          disabled={command.isPending || (!!proposal && !complete(proposal))}
          onClick={send}
        >
          {t(
            withdrawing
              ? "correction.withdraw"
              : item
                ? "correction.sendSupplement"
                : "correction.send",
          )}
        </Button>
      </div>
    </>
  );
}
