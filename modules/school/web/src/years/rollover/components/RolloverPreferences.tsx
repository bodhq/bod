import type { RolloverPreferenceReview } from "@bod/api-client/types.gen";
import type { YearRolloverModel } from "../hooks/useYearRollover";

import {
  clampPageOffset,
  DetailSection,
  EmptyState,
  Input,
  NavigationButton,
  Pagination,
  RecordRow,
  rowLabel,
  Select,
  SettingRow,
  SettingsList,
  SwitchField,
  searchText,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

export function RolloverPreferences({ model: m }: { model: YearRolloverModel }) {
  const { t } = m;
  const [search, setSearch] = useState("");
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  if (!m.copyTeaching || m.workloadContextPending || m.workloadContextError) return null;
  const plans = m.sourcePlans.filter((plan) =>
    m.sourceVersions.some((version) => version.teaching_plan_id === plan.id),
  );
  const rules = m.preview?.preference_review ?? [];
  const field = m.preferenceResource?.fields.find((item) => item.name === "code");
  const ruleName = (rule: RolloverPreferenceReview) =>
    (field && m.preferenceResource?.getValue?.(field, { ...rule })?.label) ||
    t("rollover.otherRule", { code: rule.code });
  const context = (rule: RolloverPreferenceReview) => ({
    version: rowLabel(m.versionsById.get(rule.timetable_version_id) ?? {}),
    teacher: m.names.get(String(rule.parameters.teacher_id ?? "")),
    group: m.workloads.find((row) => row.group_id === rule.parameters.group_id)?.group_name,
  });
  const filtered = rules.filter((rule) => {
    const labels = context(rule);
    return (
      (!warningsOnly || rule.warnings.length > 0) &&
      searchText(
        `${ruleName(rule)} ${labels.version} ${labels.teacher ?? ""} ${labels.group ?? ""}`,
      ).includes(searchText(search))
    );
  });
  const start = clampPageOffset(offset, filtered.length, m.pageSize);
  const changed = m.versionsChanged || (m.sourceVersionIds.length > 0 && m.selectionChanged);
  return (
    <DetailSection title={t("rollover.preferenceTitle")}>
      <div className="ui-stack">
        <p className="field-description">{t("rollover.preferenceHint")}</p>
        {plans.length > 0 ? (
          <SettingsList>
            {plans.map((plan) => {
              const id = String(plan.id);
              const selected =
                m.sourceVersionIds.find(
                  (versionId) => m.versionsById.get(versionId)?.teaching_plan_id === id,
                ) ?? "";
              const title = t("rollover.preferenceSource", { plan: rowLabel(plan) });
              return (
                <SettingRow key={id} title={title}>
                  <Select
                    searchable
                    aria-label={title}
                    value={selected}
                    onValueChange={(value) => m.selectSourceVersion(id, value)}
                  >
                    <option value="">{t("rollover.noRuleCopy")}</option>
                    {m.sourceVersions
                      .filter((version) => version.teaching_plan_id === id)
                      .map((version) => (
                        <option key={String(version.id)} value={String(version.id)}>
                          {rowLabel(version)}
                        </option>
                      ))}
                  </Select>
                </SettingRow>
              );
            })}
          </SettingsList>
        ) : (
          <EmptyState title={t("rollover.noSourceVersions")} />
        )}
        {m.sourceVersionIds.length > 0 && (
          <NavigationButton
            size="default"
            aria-label={t("rollover.clearRuleSources")}
            onClick={m.clearSourceVersions}
          >
            {t("rollover.clearRuleSources")}
          </NavigationButton>
        )}
        {!m.validVersions && <p role="status">{t("rollover.invalidVersions")}</p>}
        {changed ? (
          <p role="status">{t("rollover.ruleSelectionChanged")}</p>
        ) : rules.length > 0 ? (
          <>
            <ValueGroup>
              <ValueText>{t("rollover.ruleCount", { count: rules.length })}</ValueText>
              <ValueText>
                {t("rollover.ruleWarnings", {
                  count: rules.filter((rule) => rule.warnings.length > 0).length,
                })}
              </ValueText>
            </ValueGroup>
            <Input
              label={t("rollover.findRules")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
              }}
            />
            <SwitchField
              label={t("rollover.ruleWarningsOnly")}
              checked={warningsOnly}
              onChange={(checked) => {
                setWarningsOnly(checked);
                setOffset(0);
              }}
            />
            <ul className="ui-plain-list">
              {filtered.slice(start, start + m.pageSize).map((rule) => {
                const labels = context(rule);
                return (
                  <RecordRow key={rule.id} title={ruleName(rule)}>
                    <ValueGroup>
                      <ValueText>{labels.version}</ValueText>
                      {labels.teacher && <ValueText>{labels.teacher}</ValueText>}
                      {labels.group && <ValueText>{labels.group}</ValueText>}
                    </ValueGroup>
                    {rule.warnings.map((warning) => (
                      <ValueText key={warning} tone="warning">
                        {t(
                          warning === "teacher_ineligible"
                            ? "rollover.preferenceTeacherWarning"
                            : warning === "room_unavailable"
                              ? "rollover.preferenceRoomWarning"
                              : "rollover.unknownWarning",
                        )}
                      </ValueText>
                    ))}
                  </RecordRow>
                );
              })}
            </ul>
            {!filtered.length && <EmptyState title={t("rollover.noMatches")} />}
            <Pagination
              label={t("rollover.preferenceTitle")}
              offset={start}
              pageSize={m.pageSize}
              total={filtered.length}
              count={filtered.slice(start, start + m.pageSize).length}
              onChange={setOffset}
            />
          </>
        ) : m.sourceVersionIds.length > 0 ? (
          <p>{t("rollover.sourceHasNoRules")}</p>
        ) : (
          <p>{t("rollover.rulesNotCopied")}</p>
        )}
      </div>
    </DetailSection>
  );
}
