import type { YearRolloverModel } from "./useYearRollover";

import {
  Checkbox,
  DetailSection,
  EmptyState,
  Input,
  Pagination,
  rowLabel,
  Select,
  searchText,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { GraduationCap, School } from "lucide-react";
import { useState } from "react";

export function RolloverClasses({ model: m }: { model: YearRolloverModel }) {
  const { t } = m;
  const [view, setView] = useState("classes");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const labels = new Map(m.sourceClasses.map((row) => [String(row.id), rowLabel(row)]));
  const teachers = (m.accounts.data ?? []).filter(
    (row) => row.is_active && row.roles?.includes("teacher"),
  );
  const matches = (text: string) => searchText(text).includes(searchText(search));
  const classes = m.drafts.filter((row) => matches(labels.get(row.source_class_id) ?? ""));
  const students = m.students.filter((row) =>
    matches(
      `${m.names.get(String(row.student_id)) ?? ""} ${labels.get(String(row.class_id)) ?? ""}`,
    ),
  );
  const total = view === "classes" ? classes.length : students.length;
  const start = Math.min(offset, Math.max(0, Math.floor((total - 1) / m.pageSize) * m.pageSize));
  const count = Math.min(m.pageSize, Math.max(0, total - start));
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
        <ValueText>{t("rollover.selectedStudents", { count: m.students.length })}</ValueText>
      </ValueGroup>
      {(view === "classes" ? m.drafts.length : m.students.length) > m.pageSize && (
        <Input
          label={t("rollover.search")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
      )}

      {view === "classes"
        ? classes.slice(start, start + m.pageSize).map((row) => (
            <DetailSection key={row.source_class_id} title={labels.get(row.source_class_id)}>
              <div className="ui-stack">
                <Checkbox
                  label={t("rollover.includeClass")}
                  checked={row.included}
                  onChange={(e) => m.update(row.source_class_id, { included: e.target.checked })}
                />
                {row.included && (
                  <div className="ui-form-grid">
                    <Input
                      label={t("rollover.targetName")}
                      value={row.target_name}
                      maxLength={100}
                      onChange={(e) =>
                        m.update(row.source_class_id, { target_name: e.target.value })
                      }
                    />
                    <Select
                      label={t("rollover.grade")}
                      value={row.target_grade_level ? String(row.target_grade_level) : ""}
                      onValueChange={(value) =>
                        m.update(row.source_class_id, {
                          target_grade_level: value ? Number(value) : null,
                        })
                      }
                    >
                      <option value="">{t("rollover.unspecified")}</option>
                      {Array.from({ length: 13 }, (_, i) => i + 1).map((grade) => (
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
                        m.update(row.source_class_id, { class_teacher_id: value || null })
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
              </div>
            </DetailSection>
          ))
        : students.slice(start, start + m.pageSize).map((row) => {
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
                <ValueText>{labels.get(String(row.class_id))}</ValueText>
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
                  {m.included
                    .filter((item) => item.target_name.trim())
                    .map((item) => (
                      <option key={item.source_class_id} value={`target:${item.source_class_id}`}>
                        {item.target_name.trim()}
                      </option>
                    ))}
                </Select>
              </DetailSection>
            );
          })}
      {!total && <EmptyState title={t("rollover.noMatches")} />}
      <Pagination
        offset={start}
        count={count}
        total={total}
        pageSize={m.pageSize}
        onChange={setOffset}
      />
      {view === "classes" && <p>{t("rollover.classHint")}</p>}
      {view === "classes" && !m.valid && <p role="status">{t("rollover.invalidClasses")}</p>}
    </div>
  );
}
