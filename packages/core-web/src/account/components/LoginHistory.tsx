import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useState } from "react";

import { methodsApi } from "../../auth/methods-api";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Section } from "../../ui/layout/Page";
import { SettingRow, SettingsList } from "../../ui/layout/Settings";
import { ValueText } from "../../ui/layout/ValueText";
import { MoreRows } from "../../ui/navigation/LoadMore";

const pageSize = 5;

export function LoginHistory({ deviceName }: { deviceName: (agent: string | null) => string }) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const history = useQuery({
    queryKey: ["identity", "history"],
    queryFn: ({ signal }) => methodsApi.history(signal),
  });
  const names: Record<string, string> = {
    password: t("auth.password"),
    passkey: t("methods.key"),
    school: t("methods.school"),
    email: t("methods.email"),
    device: t("methods.device"),
  };
  return (
    <Section
      icon={<History aria-hidden="true" />}
      title={t("methods.history")}
      description={t("methods.historyHint")}
    >
      {history.isPending ? (
        <LoadingState layout="inline" />
      ) : history.isError ? (
        <ErrorState error={history.error} onRetry={history.refetch} />
      ) : !history.data.length ? (
        <p>{t("methods.noHistory")}</p>
      ) : (
        <>
          <SettingsList>
            {history.data.slice(0, offset + pageSize).map((entry) => (
              <SettingRow
                key={entry.id}
                title={deviceName(entry.user_agent)}
                description={<DateText value={entry.created_at} includeTime />}
              >
                <span>{names[entry.method] ?? t("auth.title")}</span>
                {entry.new_device && (
                  <ValueText emphasis tone="neutral">
                    {t("methods.newBrowser")}
                  </ValueText>
                )}
              </SettingRow>
            ))}
          </SettingsList>
          <MoreRows
            offset={offset}
            total={history.data.length}
            pageSize={pageSize}
            onChange={setOffset}
          />
        </>
      )}
    </Section>
  );
}
