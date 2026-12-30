import type { DelegationRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  CommandForm,
  DateText,
  DateTimeRangePicker,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  localInstant,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordRow,
  Select,
  Stack,
  SwitchField,
  schoolInstant,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useId, useState } from "react";

import { useClassChoices } from "../../completeness/hooks/useCompleteness";
import { useDelegationActions, useDelegationChoices, useDelegations } from "../api";

export function MyDelegationsButton() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("attendance.excuse") || can("classbook.manage")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("delegations.mine")}
      </Button>
      {open && (
        <Dialog
          open
          title={t("delegations.mine")}
          size="wide"
          showCancel
          onClose={() => setOpen(false)}
        >
          <DelegationsView readOnly />
        </Dialog>
      )}
    </>
  );
}

// pro povereni v tridnici, nezamenuj s obecnou spravou roli.
export function DelegationsView({ readOnly = false }: { readOnly?: boolean }) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();

  const query = useDelegations();
  const [editing, setEditing] = useState<DelegationRead | "new" | null>(null);
  const manage = !readOnly && can("classbook.manage");
  const content = (
    <Stack>
      {readOnly && <p className="panel-description">{t("delegations.hint")}</p>}
      <AsyncList
        state={queryContent(query)}
        onRetry={() => query.refetch()}
        label={t("delegations.title")}
        empty={<EmptyState title={t("delegations.empty")} />}
        getKey={(row) => row.id}
        className="ui-plain-list"
      >
        {(item) =>
          item.status === "loading" ? (
            <RecordRow pending />
          ) : (
            <RecordRow
              title={item.data.delegate_name ?? t("delegations.personUnavailable")}
              actions={
                manage && !item.data.revoked_at ? (
                  <Button variant="secondary" tone="danger" onClick={() => setEditing(item.data)}>
                    {t("delegations.revoke")}
                  </Button>
                ) : undefined
              }
            >
              <DetailList
                layout="summary"
                items={[
                  {
                    key: "class",
                    label: t("delegations.class"),
                    value: item.data.class_name ?? t("delegations.classUnavailable"),
                  },
                  {
                    key: "from",
                    label: t("delegations.from"),
                    value: <DateText value={item.data.starts_at} includeTime />,
                  },
                  {
                    key: "to",
                    label: t("delegations.to"),
                    value: <DateText value={item.data.ends_at} includeTime />,
                  },
                  {
                    key: "scope",
                    label: t("delegations.scope"),
                    value: [
                      item.data.can_view_reason ? t("delegations.read") : "",
                      item.data.can_decide ? t("delegations.decide") : "",
                    ]
                      .filter(Boolean)
                      .join(", "),
                  },
                  {
                    key: "status",
                    label: t("delegations.status"),
                    value: (
                      <Badge kind="status">
                        {t(
                          item.data.revoked_at
                            ? "delegations.revoked"
                            : item.data.active
                              ? "delegations.active"
                              : Date.parse(item.data.starts_at) > Date.now()
                                ? "delegations.upcoming"
                                : "delegations.expired",
                        )}
                      </Badge>
                    ),
                  },
                ]}
              />
            </RecordRow>
          )
        }
      </AsyncList>
      <LoadMore {...query.continuation} />
      {editing && (
        <DelegationForm
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
  return readOnly ? (
    content
  ) : (
    <Panel stack>
      <PanelHeader
        variant="page"
        description={t("delegations.hint")}
        title={t("delegations.title")}
      />
      <PanelToolbar>
        {manage ? (
          <Button onClick={() => setEditing("new")}>{t("delegations.add")}</Button>
        ) : undefined}
      </PanelToolbar>
      {content}
    </Panel>
  );
}

function DelegationForm({ existing, onClose }: { existing?: DelegationRead; onClose: () => void }) {
  const { t } = useTranslation("classbook");
  const actions = useDelegationActions();
  const choices = useDelegationChoices(!existing);
  const classes = useClassChoices(!existing);
  const years = new Map(classes.data?.map((row) => [row.school_year_id, row.school_year_name]));
  const id = useId();
  const [v, set] = useState(() => ({
    classId: "",
    teacher: "",
    starts: localInstant(new Date().toISOString()),
    ends: localInstant(new Date(Date.now() + 7 * 86400000).toISOString()),
    read: false,
    decide: false,
  }));
  let starts = "",
    ends = "";
  try {
    starts = schoolInstant(v.starts);
    ends = schoolInstant(v.ends);
  } catch {
    /* neuplny cas zatim nelze odeslat */
  }
  const valid =
    choices.isSuccess &&
    classes.isSuccess &&
    choices.data.classes.some((row) => row.id === v.classId) &&
    choices.data.teachers.some((row) => row.id === v.teacher) &&
    (v.read || v.decide) &&
    !!starts &&
    !!ends &&
    starts < ends &&
    Date.parse(ends) > Date.now() &&
    Date.parse(ends) - Date.parse(starts) <= 366 * 86400000;
  return (
    <CommandForm
      presentation="dialog"
      title={t(existing ? "delegations.revoke" : "delegations.add")}
      values={v}
      onClose={onClose}
      submitTone={existing ? "danger" : undefined}
      submitLabel={t(existing ? "delegations.revoke" : "delegations.save")}
      disabled={!existing && !valid}
      onSubmit={() =>
        existing
          ? actions.revoke(existing)
          : actions.create({
              class_id: v.classId,
              delegate_id: v.teacher,
              starts_at: starts,
              ends_at: ends,
              can_view_reason: v.read,
              can_decide: v.decide,
            })
      }
    >
      {existing ? (
        <>
          <p>{t("delegations.revokeHint")}</p>
          <DetailList
            layout="summary"
            items={[
              {
                key: "person",
                label: t("delegations.teacher"),
                value: existing.delegate_name ?? t("delegations.personUnavailable"),
              },
              {
                key: "class",
                label: t("delegations.class"),
                value: existing.class_name ?? t("delegations.classUnavailable"),
              },
            ]}
          />
        </>
      ) : choices.isError ? (
        <ErrorState error={choices.error} onRetry={choices.refetch} />
      ) : classes.isError ? (
        <ErrorState error={classes.error} onRetry={classes.refetch} />
      ) : choices.isPending || classes.isPending ? (
        <LoadingState layout="detail" />
      ) : !choices.data.classes.length || !choices.data.teachers.length ? (
        <EmptyState title={t("delegations.noChoices")} />
      ) : (
        <>
          <Select
            required
            searchable
            label={t("delegations.class")}
            value={v.classId}
            onValueChange={(classId) => set({ ...v, classId })}
          >
            <option value="">{t("delegations.chooseClass")}</option>
            {choices.data.classes.map((row) => (
              <option
                data-category={years.get(row.school_year_id ?? "")}
                key={row.id}
                value={row.id}
              >
                {[row.name, years.get(row.school_year_id ?? "")].filter(Boolean).join(", ")}
              </option>
            ))}
          </Select>
          <Select
            required
            searchable
            label={t("delegations.teacher")}
            value={v.teacher}
            onValueChange={(teacher) => set({ ...v, teacher })}
          >
            <option value="">{t("delegations.chooseTeacher")}</option>
            {choices.data.teachers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.record_code && row.record_code !== row.name
                  ? `${row.name} (${row.record_code})`
                  : row.name}
              </option>
            ))}
          </Select>
          <DateTimeRangePicker
            required
            value={{ from: v.starts, to: v.ends }}
            onChange={({ from: starts, to: ends }) => set({ ...v, starts, ends })}
          />
          <SwitchField
            id={`${id}-read`}
            label={t("delegations.read")}
            checked={v.read}
            onChange={(read) => set({ ...v, read })}
          />
          <SwitchField
            id={`${id}-decide`}
            label={t("delegations.decide")}
            checked={v.decide}
            onChange={(decide) => set({ ...v, decide })}
          />
          <p>{t("delegations.permissionsHint")}</p>
        </>
      )}
    </CommandForm>
  );
}
