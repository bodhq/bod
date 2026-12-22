import type { ConfigurationRead } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { CommandForm } from "../../records/components/CommandForm";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Select } from "../../ui/forms/Select";
import { Panel } from "../../ui/layout/Panel";
import { SettingRow, SettingsList } from "../../ui/layout/Settings";
import { systemQueries, useSystemActions } from "../api";

export function ConfigurationPanel() {
  const query = useQuery(systemQueries.configuration());
  const [saved, setSaved] = useState<ConfigurationRead | null>(null);
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error)
    return (
      <Panel>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  return (
    <ConfigurationForm
      key={saved?.revision ?? "initial"}
      configuration={saved ?? query.data}
      onSaved={setSaved}
    />
  );
}

function ConfigurationForm({
  configuration: initial,
  onSaved,
}: {
  configuration: ConfigurationRead;
  onSaved: (result: ConfigurationRead) => void;
}) {
  const { t } = useTranslation();
  const actions = useSystemActions();
  const [configuration] = useState(initial);
  const [values, set] = useState({
    locale: configuration.locale,
    timezone: configuration.timezone,
  });
  const zones = [...new Set([configuration.timezone, ...Intl.supportedValuesOf("timeZone")])];
  const dirty =
    values.locale !== configuration.locale || values.timezone !== configuration.timezone;
  return (
    <CommandForm
      recoverable
      title={t("system.configuration")}
      values={values}
      disabled={!dirty}
      onClose={() => set({ locale: configuration.locale, timezone: configuration.timezone })}
      onSubmit={() =>
        actions.configuration({ ...values, expected_revision: configuration.revision })
      }
      onSaved={(result) => onSaved(result as ConfigurationRead)}
    >
      <p className="panel-description">{t("system.configurationHint")}</p>
      <SettingsList>
        <SettingRow title={t("system.locale")}>
          <LanguageChoice
            aria-label={t("system.locale")}
            value={values.locale}
            onChange={(locale) => set({ ...values, locale })}
          />
        </SettingRow>
        <SettingRow title={t("system.timezone")} description={t("system.timezoneHint")}>
          <Select
            searchable
            aria-label={t("system.timezone")}
            value={values.timezone}
            onValueChange={(timezone) => set({ ...values, timezone })}
          >
            {zones.map((zone) => (
              <option
                data-category={zone.includes("/") ? zone.split("/")[0] : undefined}
                key={zone}
                value={zone}
              >
                {zone}
              </option>
            ))}
          </Select>
        </SettingRow>
      </SettingsList>
    </CommandForm>
  );
}
