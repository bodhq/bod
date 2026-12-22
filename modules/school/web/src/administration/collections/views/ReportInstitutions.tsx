import {
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  Select,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reporting } from "../api";
import { CollectionsView } from "./CollectionsView";
import { ReportProfiles } from "./ReportProfiles";

export function ReportInstitutions({ expert }: { expert: boolean }) {
  const { t } = useTranslation("school");
  const schools = useQuery(reporting.schools(expert));
  const [selected, select] = useState("");
  const school =
    schools.data?.find((row) => row.id === selected) ??
    (!selected && schools.data?.length === 1 ? schools.data[0] : undefined);
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader title={t(expert ? "report.expertReview" : "admin.collections")} />
        {schools.isError ? (
          <ErrorState error={schools.error} onRetry={schools.refetch} />
        ) : schools.isPending ? (
          <LoadingState />
        ) : !schools.data.length ? (
          <EmptyState
            title={t(expert ? "report.noAssignment" : "admin.noInstitutions")}
            description={expert ? t("report.assignmentHint") : undefined}
          />
        ) : schools.data.length === 1 && school ? (
          <TextContent>
            {t("report.institution", { name: school.name, izo: school.izo })}
          </TextContent>
        ) : (
          <Select
            label={t("admin.institution")}
            searchable
            value={school?.id ?? ""}
            onValueChange={select}
          >
            {!school && <option value="">{t("identity.chooseSchool")}</option>}
            {schools.data.map((row) => (
              <option key={row.id} value={row.id}>
                {t("report.institution", { name: row.name, izo: row.izo })}
              </option>
            ))}
          </Select>
        )}
      </Panel>
      {schools.isSuccess &&
        school &&
        (expert ? (
          <ReportProfiles key={school.id} institution={school} />
        ) : (
          <CollectionsView key={school.id} institution={school} />
        ))}
    </div>
  );
}
