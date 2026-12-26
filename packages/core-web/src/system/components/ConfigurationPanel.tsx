import type { ConfigurationRead } from "@bod/api-client";
import type { ReactNode } from "react";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { CommandForm } from "../../records/components/CommandForm";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { FormActions } from "../../ui/forms/FormActions";
import { Select } from "../../ui/forms/Select";
import { Section } from "../../ui/layout/Page";
import { SettingRow, SettingsList } from "../../ui/layout/Settings";
import { systemQueries, useSystemActions } from "../api";

export function ConfigurationPanel() {
  const query = useQuery(systemQueries.configuration());
  const [saved, setSaved] = useState<ConfigurationRead | null>(null);
  const { t } = useTranslation();
  return (
    <Section title={t("system.configuration")} description={t("system.configurationHint")}>
      {query.isPending ? (
        <LoadingState
          placeholder={
            <div className="ui-stack">
              <ConfigurationFields
                language={<Skeleton variant="control" />}
                timezone={<Skeleton variant="control" />}
              />
              <FormActions busy onCancel={() => undefined} />
            </div>
          }
        />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <ConfigurationForm
          key={saved?.revision ?? "initial"}
          configuration={saved ?? query.data}
          onSaved={setSaved}
        />
      )}
    </Section>
  );
}

function ConfigurationFields({ language, timezone }: { language: ReactNode; timezone: ReactNode }) {
  const { t } = useTranslation();
  return (
    <SettingsList>
      <SettingRow title={t("system.locale")}>{language}</SettingRow>
      <SettingRow title={t("system.timezone")} description={t("system.timezoneHint")}>
        {timezone}
      </SettingRow>
    </SettingsList>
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
      presentation="inline"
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
      <ConfigurationFields
        language={
          <LanguageChoice
            aria-label={t("system.locale")}
            value={values.locale}
            onChange={(locale) => set({ ...values, locale })}
          />
        }
        timezone={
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
        }
      />
    </CommandForm>
  );
}
