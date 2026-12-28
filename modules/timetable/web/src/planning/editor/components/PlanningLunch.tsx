import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Button,
  DatePicker,
  DetailList,
  Dialog,
  DialogActions,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Stack,
  standaloneLabel,
  useQueryValue,
  useTranslation,
  ValueText,
} from "@bod/core";
import { Utensils } from "lucide-react";
import { useState } from "react";

import { usePlanningLunch } from "../../analysis/hooks/usePlanningLunch";

type Model = ReturnType<typeof useTimetableStudio>;

export function PlanningLunch({ model, onRules }: { model: Model; onRules?: () => void }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavigationButton
        size="default"
        aria-label={t("lunch.open")}
        title={t("lunch.open")}
        onClick={() => setOpen(true)}
      >
        <Utensils size={18} aria-hidden="true" />
        <span className="planner-tool-label">{t("lunch.open")}</span>
      </NavigationButton>
      {open && <LunchDialog model={model} onClose={() => setOpen(false)} onRules={onRules} />}
    </>
  );
}

function LunchDialog({
  model,
  onClose,
  onRules,
}: {
  model: Model;
  onClose: () => void;
  onRules?: () => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [, setRule] = useQueryValue("rule");
  const m = usePlanningLunch({
    versionId: String(model.version.id),
    revision: model.data.overview?.revision ?? "",
    from: model.context.from,
    to: model.context.to,
    group: model.groupId,
    teacher: model.teacherId,
  });
  const data = m.query.data;
  const stale = !!data && data.revision !== model.data.overview?.revision;
  const time = (value: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      timeZone: data?.timezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  const rules = onRules && (
    <Button
      variant="secondary"
      onClick={() => {
        setRule("lunch_break");
        onClose();
        onRules();
      }}
    >
      {t("lunch.rules")}
    </Button>
  );
  return (
    <Dialog
      open
      title={t("lunch.title")}
      description={t("lunch.description")}
      onClose={onClose}
      showCancel
    >
      <Stack>
        <DatePicker
          label={t("studio.week")}
          selection="week"
          required
          value={m.start}
          onChange={m.setChosen}
        />
        <p>{t("lunch.actualDates")}</p>
        {!m.scoped || !m.start ? (
          <EmptyState title={t(m.scoped ? "lunch.invalidScope" : "lunch.chooseScope")} />
        ) : m.query.isPending ? (
          <LoadingState layout="list">{t("lunch.loading")}</LoadingState>
        ) : m.query.isError ? (
          <ErrorState error={m.query.error} onRetry={m.query.refetch} />
        ) : stale ? (
          <ErrorState
            title={t("commands.changed")}
            onRetry={() => Promise.all([model.data.retry(), m.query.refetch()])}
          />
        ) : (
          data && (
            <>
              {!!data.issues.length && <ErrorState title={t("lunch.invalidRules")} />}
              {!data.rule_count ? (
                <EmptyState title={t("lunch.noRules")} />
              ) : !data.breaks.length ? (
                !data.issues.length && <EmptyState title={t("lunch.empty")} />
              ) : (
                <DetailList
                  items={data.breaks.map((row) => ({
                    key: `${row.day}:${row.entity_type}:${row.entity_id}:${row.preference_id}`,
                    label: (
                      <Stack spacing="label">
                        <time dateTime={row.day}>
                          {standaloneLabel(
                            new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                              weekday: "short",
                              day: "numeric",
                              month: "numeric",
                              timeZone: "UTC",
                            }).format(new Date(`${row.day}T12:00:00Z`)),
                            i18n.language,
                          )}
                        </time>
                        <span>
                          {row.entity_type === "teacher"
                            ? model.name(row.entity_id, "users", t("studio.teacher"))
                            : model.name(row.group_id, "teaching_groups", t("studio.group"))}
                        </span>
                      </Stack>
                    ),
                    value: (
                      <Stack spacing="label">
                        {row.starts_at && row.ends_at && (
                          <span>
                            {time(row.starts_at)}–{time(row.ends_at)}
                          </span>
                        )}
                        {row.status !== "available" && (
                          <ValueText tone="warning">
                            {t(row.status === "missing" ? "lunch.missing" : "lunch.unverified")}
                          </ValueText>
                        )}
                      </Stack>
                    ),
                  }))}
                />
              )}
            </>
          )
        )}
      </Stack>
      {rules && <DialogActions>{rules}</DialogActions>}
    </Dialog>
  );
}
