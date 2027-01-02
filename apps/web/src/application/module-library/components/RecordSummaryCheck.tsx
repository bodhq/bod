import type { SummaryAccess, SummaryDecision, SummaryOffer } from "@bod/api-client/types.gen";

import {
  Button,
  DetailSection,
  FormFeedback,
  formatLocale,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";

import { useSummaryAccess } from "../hooks/useSummaryAccess";

const messages = {
  empty: "summaryEmpty",
  overlap: "summaryOverlap",
  disjoint: "summaryDisjoint",
} as const;

export function RecordSummaryCheck({
  title,
  scope,
  target,
  access,
  session,
}: {
  title: string;
  scope: SummaryOffer;
  target: Omit<SummaryDecision, "revoke">;
  access?: SummaryAccess | null;
  session: number;
}) {
  const { t, i18n } = useTranslation("library");
  const dates = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    timeZone: "UTC",
  });
  const { check, decision } = useSummaryAccess(target, session, access);
  const time =
    access &&
    new Intl.DateTimeFormat(formatLocale(i18n.language), {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(access.expires_at));
  return (
    <DetailSection
      title={t("summaryTitle", { title })}
      actions={
        <>
          {access && (
            <Button
              disabled={check.isPending || decision.isPending}
              isLoading={check.isPending}
              onClick={() => check.mutate(access.id)}
            >
              {t(check.isPending ? "runningForm" : "summaryCheck")}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={decision.isPending}
            onClick={() => decision.mutate()}
          >
            {access ? t("revokeSummary") : t("allowSummary", { minutes: scope.duration_minutes })}
          </Button>
        </>
      }
    >
      <Stack spacing="compact">
        <SupportingText>
          {t("summaryScope", {
            izo: scope.izo,
            profile: scope.profile,
            period: dates.formatRange(new Date(scope.start), new Date(scope.end)),
          })}
        </SupportingText>
        <SupportingText>{t("summaryPrivacy")}</SupportingText>
        <SupportingText>{time ? t("summaryWindow", { time }) : t("summaryConsent")}</SupportingText>
        <FormFeedback
          error={check.isError || decision.isError ? t("summaryFailed") : undefined}
          status={check.data ? t(messages[check.data.status]) : undefined}
        />
      </Stack>
    </DetailSection>
  );
}
