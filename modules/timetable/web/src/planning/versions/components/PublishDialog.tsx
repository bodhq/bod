import type { TimetableIssue, VersionOverview } from "@bod/api-client/types.gen";

import {
  addDays,
  Checkbox,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  ErrorState,
  FormActions,
  NavigationButton,
  Stack,
  SupportingText,
  useActionFeedback,
  useAuthStore,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { hashKey, useMutation } from "@tanstack/react-query";
import { type ComponentProps, useRef, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { getVersionOverview, versionApi } from "../api";

// Publikace změní revizi, stav a editovatelnost. Při ztrátě odpovědi porovnáme obsah.
function scheduleKey(value: VersionOverview) {
  return hashKey([
    value.entries.toSorted((a, b) => a.id.localeCompare(b.id)),
    value.assignments.toSorted((a, b) =>
      a.teaching_assignment_id.localeCompare(b.teaching_assignment_id),
    ),
    value.cycle_weeks.toSorted((a, b) => a.id.localeCompare(b.id)),
    value.time_slots.toSorted((a, b) => a.id.localeCompare(b.id)),
    value.plan.cycle_anchor_monday,
    value.plan.school_year_id,
    value.plan.timezone,
  ]);
}

// pro potvrzeni zverejneni zkontrolovane verze, neobchazej kontrolu revize.
export function PublishDialog({
  overview,
  from,
  to,
  warnings,
  context,
  onClose,
  onReview,
}: {
  overview: VersionOverview;
  from: string;
  to: string;
  warnings: TimetableIssue[];
  context: ComponentProps<typeof PlanningIssues>["context"];
  onClose: () => void;
  onReview: () => void;
}) {
  const notify = useActionFeedback();
  const { t } = useTranslation("timetable");
  const [snapshot] = useState(() => ({
    overview,
    from,
    to,
    warnings: [...warnings],
    context,
    session: useAuthStore.getState().sessionVersion,
  }));
  const [acknowledged, setAcknowledged] = useState(false);
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const version = snapshot.overview.version;
  const ensureSession = () => {
    if (snapshot.session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("commands.session"));
  };
  const attempted = useRef(false);
  const staleReview = () =>
    Object.assign(new Error(t("commands.changed")), { reason: "stale_revision" });
  const matchesVersion = (candidate: VersionOverview["version"]) =>
    candidate.id === version.id &&
    candidate.teaching_plan_id === version.teaching_plan_id &&
    candidate.time_grid_id === version.time_grid_id &&
    candidate.valid_from === version.valid_from &&
    (candidate.valid_to === version.valid_to ||
      (!version.valid_to &&
        candidate.status === "published" &&
        candidate.valid_to === snapshot.to));
  const publish = useMutation({
    retry: false,
    mutationFn: async () => {
      ensureSession();
      if (snapshot.warnings.length && !acknowledged)
        throw new Error(t("publication.acknowledgeRequired"));
      const current = await getVersionOverview(version.id);
      ensureSession();
      if (
        !matchesVersion(current.version) ||
        current.plan.id !== version.teaching_plan_id ||
        snapshot.overview.plan.id !== version.teaching_plan_id ||
        scheduleKey(current) !== scheduleKey(snapshot.overview)
      )
        throw staleReview();
      if (current.version.status === "published") {
        if (!attempted.current) throw staleReview();
        return current.version;
      }
      if (current.version.status !== "draft" || current.revision !== snapshot.overview.revision)
        throw staleReview();
      attempted.current = true;
      const receipt = await command(
        `publish:${version.id}`,
        snapshot.overview.revision,
        {},
        (body) => versionApi.publish({ path: { version_id: version.id }, body }),
      );
      if (!matchesVersion(receipt) || receipt.status !== "published") throw staleReview();
      return receipt;
    },
    onSuccess: async () => {
      await refresh();
      onClose();
      notify("published");
    },
  });
  const stale =
    publish.error && "reason" in publish.error && publish.error.reason === "stale_revision";
  return (
    <Dialog
      open
      title={t("publication.confirmTitle")}
      description={t("publication.confirmHint")}
      onClose={() => {
        if (!publish.isPending) onClose();
      }}
      busy={publish.isPending}
      size="wide"
    >
      <Stack>
        <DetailList
          layout="pairs"
          items={[
            { key: "plan", label: t("publication.plan"), value: snapshot.overview.plan.name },
            { key: "version", label: t("version.name"), value: version.name },
            {
              key: "from",
              kind: "date",
              label: t("version.from"),
              value: snapshot.from ? (
                <DateText value={snapshot.from} />
              ) : (
                t("publication.schoolYearStart")
              ),
            },
            {
              key: "to",
              kind: "date",
              label: t("version.to"),
              value: snapshot.to ? (
                <DateText value={addDays(snapshot.to, -1)} />
              ) : (
                t("publication.schoolYearEnd")
              ),
            },
            {
              key: "assignments",
              label: t("publication.assignments"),
              value: snapshot.overview.assignments.length,
            },
            {
              key: "entries",
              label: t("publication.entries"),
              value: snapshot.overview.entries.length,
            },
          ]}
        />
        <DetailSection title={t("publication.effectsTitle")}>
          <p>{t("publication.effects")}</p>
          <SupportingText>{t("publication.substitutionHint")}</SupportingText>
        </DetailSection>
        {!!snapshot.warnings.length && (
          <DetailSection title={t("publication.reviewNotes")}>
            <PlanningIssues issues={snapshot.warnings} context={snapshot.context} />
            <Checkbox
              label={t("publication.acknowledge")}
              checked={acknowledged}
              disabled={publish.isPending}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />
          </DetailSection>
        )}
        {publish.error && (
          <ErrorState
            error={publish.error}
            action={
              <NavigationButton size="default" disabled={publish.isPending} onClick={onReview}>
                {t("publication.returnToReview")}
              </NavigationButton>
            }
          />
        )}
        <FormActions
          onCancel={onClose}
          pending={publish.isPending}
          disabled={!!stale || (snapshot.warnings.length > 0 && !acknowledged)}
          submitLabel={t("studio.publish")}
          onSubmit={() => publish.mutate()}
        />
      </Stack>
    </Dialog>
  );
}
