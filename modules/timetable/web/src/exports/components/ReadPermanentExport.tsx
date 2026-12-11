import {
  addDays,
  Button,
  ChoiceGroup,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  rowLabel,
  Select,
  useAuthUser,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { exportApi } from "../api";
import { type PermanentScope, permanentSheet, publishedContent } from "../permanent-export";
import "../permanent-print.css";
import { useTimetablePrint } from "../useTimetablePrint";
import { PermanentTimetableSheet } from "./PermanentTimetableSheet";

type Props = {
  from: string;
  studentId?: string;
  selection: string;
  name: string;
  groupIds: string[];
};
export function ReadPermanentExport(props: Props) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("permanent.open")}
      </Button>
      {open && <ReadDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
function ReadDialog({
  from,
  studentId = "",
  selection,
  name,
  groupIds,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const user = useAuthUser();
  const role = schoolRole(user);
  const [version, setVersion] = useState("");
  const [week, setWeek] = useState("");
  const query = useQuery({
    queryKey: [...workspaceKey, "published-templates", from, studentId],
    queryFn: ({ signal }) => exportApi.templates(from, addDays(from, 56), studentId, signal),
  });
  const template =
    query.data?.find((item) => item.version.id === version) ??
    query.data?.find(
      (item) =>
        (!item.version.valid_from || item.version.valid_from <= from) &&
        (!item.version.valid_to || item.version.valid_to > from),
    ) ??
    query.data?.[0];
  const [kind, entity] = selection.split(":");
  const scope: PermanentScope =
    role === "student" || role === "parent"
      ? "student"
      : kind === "teacher" || kind === "room"
        ? kind
        : kind === "class" || kind === "group"
          ? "group"
          : role === "teacher"
            ? "teacher"
            : "group";
  const selectedGroups = [
    ...new Set(
      [
        entity,
        ...groupIds,
        ...(template?.entries
          .filter((entry) => entry.group_source_class_id === entity)
          .map((entry) => entry.group_id) ?? []),
      ].filter((value): value is string => !!value),
    ),
  ];
  if (kind === "class" && template) {
    const divisions = new Set(
      template.entries
        .filter((entry) => selectedGroups.includes(entry.group_id))
        .map((entry) => entry.group_division_id)
        .filter(Boolean),
    );
    for (const entry of template.entries)
      if (entry.group_division_id && divisions.has(entry.group_division_id))
        selectedGroups.push(entry.group_id);
  }
  const sheet = template
    ? permanentSheet(
        publishedContent(template),
        scope,
        entity || user?.id || "",
        week,
        selectedGroups,
      )
    : null;
  const ready = !!sheet?.days.some((day) => day.cells.some((cell) => cell.length));
  const label = name || (user ? rowLabel(user) : t("permanent.title"));
  const { content, pending, error, print } = useTimetablePrint(
    `${t("permanent.title")} ${label}`,
    ready,
  );
  return (
    <Dialog
      open
      size="wide"
      title={t("permanent.open")}
      description={t("permanent.hint")}
      onClose={onClose}
      busy={pending}
    >
      <div className="ui-stack">
        {query.isPending ? (
          <LoadingState layout="canvas" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : !template || !sheet || !ready ? (
          <EmptyState title={t("permanent.empty")} />
        ) : (
          <>
            {(query.data?.length ?? 0) > 1 && (
              <Select
                label={t("permanent.variant")}
                value={template.version.id}
                onValueChange={(value) => {
                  setVersion(value);
                  setWeek("");
                }}
              >
                {query.data?.map((item) => (
                  <option value={item.version.id} key={item.version.id}>
                    {item.version.name}
                    {item.version.valid_from ? `, ${dateLabel(item.version.valid_from)}` : ""}
                  </option>
                ))}
              </Select>
            )}
            {template.cycle_weeks.length > 1 && (
              <ChoiceGroup
                stretch={false}
                label={t("permanent.weeks")}
                value={week}
                onChange={setWeek}
                options={[
                  { value: "", label: t("permanent.allWeeks") },
                  ...template.cycle_weeks.map((item) => ({ value: item.id, label: item.code })),
                ]}
              />
            )}
            <p>{t("permanent.format")}</p>
            <section
              className="permanent-print-preview"
              aria-label={t("permanent.preview")}
              // biome-ignore lint/a11y/noNoninteractiveTabindex: posouvatelny tiskovy nahled musi byt pristupny klavesnici
              tabIndex={0}
            >
              <div className="permanent-print-pages" ref={content}>
                <PermanentTimetableSheet
                  sheet={sheet}
                  scope={scope}
                  name={label}
                  version={template.version.name}
                  status={t("planner.publishedStatus")}
                  validity={
                    template.version.valid_from && template.version.valid_to
                      ? t("permanent.validity", {
                          from: dateLabel(template.version.valid_from),
                          to: dateLabel(addDays(template.version.valid_to, -1)),
                        })
                      : ""
                  }
                />
              </div>
            </section>
          </>
        )}
        {error != null && <ErrorState error={error} onRetry={() => void print()} />}
        <FormActions
          onCancel={onClose}
          cancelLabel={t("copy.close")}
          submitLabel={t("export.print")}
          onSubmit={() => void print()}
          disabled={!ready}
          pending={pending}
        />
      </div>
    </Dialog>
  );
}
