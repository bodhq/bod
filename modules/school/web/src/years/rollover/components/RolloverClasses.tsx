import type { YearRolloverModel } from "../hooks/useYearRollover";

import {
  ChoiceGroup,
  clampPageOffset,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  MoreRows,
  NavigationButton,
  rowLabel,
  Select,
  searchText,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { GraduationCap, School } from "lucide-react";
import { useEffect, useState } from "react";

import { gradeOptions, targetNameLimit, targetNameTooLong } from "../model";

export function RolloverClasses({ model: m }: { model: YearRolloverModel }) {
  const { t } = m;
  const { t: coreT } = useTranslation();
  const [view, setView] = useState("classes");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!focusTarget) return;
    const control = document.getElementById(`rollover-target-${focusTarget}`);
    if (control) {
      control.focus();
      setFocusTarget(null);
    }
  }, [focusTarget]);
  const labels = new Map(m.sourceClasses.map((row) => [String(row.id), rowLabel(row)]));
  const sourceName = (id: string) => labels.get(id) ?? coreT("common.notAvailable");
  const teachers = (m.accounts.data ?? []).filter(
    (row) => row.is_active && row.roles?.includes("teacher"),
  );
  const matches = (text: string) => searchText(text).includes(searchText(search));
  const classes = m.drafts.filter((row) => matches(labels.get(row.source_class_id) ?? ""));
  const students = m.students.filter((row) =>
    matches(
      `${m.names.get(String(row.student_id)) ?? ""} ${m.usernames.get(String(row.student_id)) ?? ""} ${labels.get(String(row.class_id)) ?? ""}`,
    ),
  );
  const total = view === "classes" ? classes.length : students.length;
  const start = clampPageOffset(offset, total, m.pageSize);

  return (
    <div className="ui-stack">
      <ViewSwitcher
        label={t("rollover.mapping")}
        value={view}
        onChange={(value) => {
          setView(value);
          setOffset(0);
          setSearch("");
        }}
        items={[
          { id: "classes", title: t("rollover.classes"), icon: School },
          { id: "students", title: t("rollover.exceptions"), icon: GraduationCap },
        ]}
      />
      {view === "students" && <p>{t("rollover.exceptionHint")}</p>}
      <ValueGroup>
        <ValueText>{t("rollover.selectedClasses", { count: m.included.length })}</ValueText>
        <ValueText>{t("rollover.graduatingClasses", { count: m.graduating.length })}</ValueText>
        <ValueText>{t("rollover.skippedClasses", { count: m.skipped.length })}</ValueText>
        <ValueText>{t("rollover.selectedStudents", { count: m.students.length })}</ValueText>
      </ValueGroup>
      {(view === "classes" ? m.drafts.length : m.students.length) > m.pageSize && (
        <Input
          type="search"
          label={t("rollover.search")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
      )}

      {view === "classes"
        ? classes.slice(0, start + m.pageSize).map((row) => (
            <DetailSection
              key={row.key}
              title={
                row.default_for_source
                  ? sourceName(row.source_class_id)
                  : t("rollover.additionalTarget", { source: sourceName(row.source_class_id) })
              }
            >
              <div className="ui-stack">
                {row.default_for_source && (
                  <ChoiceGroup
                    label={t("rollover.classOutcome")}
                    optionContext={sourceName(row.source_class_id)}
                    value={row.outcome}
                    onChange={(outcome) => m.update(row.key, { outcome })}
                    options={[
                      { value: "transfer", label: t("rollover.includeClass") },
                      { value: "graduate", label: t("rollover.graduateClass") },
                      { value: "skip", label: t("rollover.skipClass") },
                    ]}
                  />
                )}
                {row.outcome !== "transfer" && (
                  <p>
                    {t(row.outcome === "graduate" ? "rollover.graduateHint" : "rollover.skipHint")}
                  </p>
                )}
                {row.outcome === "transfer" && (
                  <div className="ui-form-grid">
                    <Input
                      id={`rollover-target-${row.key}`}
                      label={t("rollover.targetName")}
                      value={row.target_name}
                      error={
                        targetNameTooLong(row.target_name)
                          ? t("rollover.targetNameTooLong", { limit: targetNameLimit })
                          : undefined
                      }
                      onChange={(e) => m.update(row.key, { target_name: e.target.value })}
                    />
                    <Select
                      label={t("rollover.grade")}
                      value={row.target_grade_level ? String(row.target_grade_level) : ""}
                      onValueChange={(value) =>
                        m.update(row.key, {
                          target_grade_level: value ? Number(value) : null,
                        })
                      }
                    >
                      <option value="">{t("rollover.unspecified")}</option>
                      {gradeOptions.map((grade) => (
                        <option key={grade} value={grade}>
                          {t("rollover.gradeValue", { grade })}
                        </option>
                      ))}
                    </Select>
                    <Select
                      searchable
                      label={t("rollover.teacher")}
                      value={row.class_teacher_id ?? ""}
                      onValueChange={(value) =>
                        m.update(row.key, { class_teacher_id: value || null })
                      }
                    >
                      <option value="">{t("rollover.noTeacher")}</option>
                      {row.class_teacher_id &&
                        !teachers.some((person) => person.id === row.class_teacher_id) && (
                          <option value={row.class_teacher_id}>
                            {m.names.get(row.class_teacher_id) ?? t("rollover.unavailableTeacher")}
                          </option>
                        )}
                      {teachers.map((teacher) => (
                        <option key={teacher.id} value={teacher.id}>
                          {rowLabel(teacher)}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                {row.outcome === "transfer" &&
                  (row.default_for_source ? (
                    <NavigationButton
                      size="default"
                      aria-label={t("rollover.addTarget", {
                        source: sourceName(row.source_class_id),
                      })}
                      onClick={() => {
                        setSearch("");
                        setOffset(Math.floor(m.drafts.length / m.pageSize) * m.pageSize);
                        setFocusTarget(m.addTarget(row.key));
                      }}
                    >
                      {t("rollover.addTarget", { source: sourceName(row.source_class_id) })}
                    </NavigationButton>
                  ) : (
                    <NavigationButton
                      size="default"
                      aria-label={t("rollover.removeTarget", { name: row.target_name })}
                      onClick={() => m.removeTarget(row.key)}
                    >
                      {t("rollover.removeTarget", { name: row.target_name })}
                    </NavigationButton>
                  ))}
              </div>
            </DetailSection>
          ))
        : students.slice(0, start + m.pageSize).map((row) => {
            const id = String(row.student_id),
              value = Object.hasOwn(m.destinations, id)
                ? m.destinations[id] === null
                  ? "graduate"
                  : `target:${m.destinations[id]}`
                : "default";
            return (
              <DetailSection
                key={String(row.id)}
                title={m.names.get(id) ?? t("rollover.unavailableStudent")}
              >
                <ValueGroup>
                  <ValueText>{labels.get(String(row.class_id))}</ValueText>
                  {m.usernames.get(id) && <ValueText>{m.usernames.get(id)}</ValueText>}
                </ValueGroup>
                <Select
                  searchable
                  label={t("rollover.destination")}
                  value={value}
                  onValueChange={(next) =>
                    m.setDestination(
                      id,
                      next === "default" ? undefined : next === "graduate" ? null : next.slice(7),
                    )
                  }
                >
                  <option value="default">{t("rollover.followClass")}</option>
                  <option value="graduate">{t("rollover.graduate")}</option>
                  {value.startsWith("target:") &&
                    (m.graduatingIds.has(String(row.class_id)) ||
                      !m.included.some((item) => item.key === value.slice(7))) && (
                      <option value={value} disabled>
                        {t("rollover.invalidTarget")}
                      </option>
                    )}
                  {m.included
                    .filter(
                      (item) =>
                        item.target_name.trim() && !m.graduatingIds.has(String(row.class_id)),
                    )
                    .map((item) => (
                      <option
                        data-category={
                          item.target_grade_level
                            ? t("rollover.gradeValue", { grade: item.target_grade_level })
                            : undefined
                        }
                        key={item.key}
                        value={`target:${item.key}`}
                      >
                        {item.target_name.trim()}
                      </option>
                    ))}
                </Select>
              </DetailSection>
            );
          })}
      {!total && <EmptyState title={t("rollover.noMatches")} />}
      <MoreRows offset={start} total={total} pageSize={m.pageSize} onChange={setOffset} />
      {view === "classes" && <p>{t("rollover.classHint")}</p>}
      {view === "classes" && m.included.some((row) => !row.default_for_source) && (
        <p>{t("rollover.splitHint")}</p>
      )}
      {view === "classes" && !m.valid && <p role="status">{t("rollover.invalidClasses")}</p>}
      {!m.validDestinations && <p role="status">{t("rollover.invalidDestination")}</p>}
      {m.workloadContextError && (
        <ErrorState error={m.workloadContextError} onRetry={m.reloadWorkloadContext} />
      )}
      {!m.validVersions && !m.workloadContextPending && !m.workloadContextError && (
        <DetailSection title={t("rollover.invalidVersionTitle")}>
          <p>{t("rollover.invalidVersions")}</p>
          <NavigationButton
            size="default"
            aria-label={t("rollover.clearRuleSources")}
            onClick={m.clearSourceVersions}
          >
            {t("rollover.clearRuleSources")}
          </NavigationButton>
        </DetailSection>
      )}
    </div>
  );
}
