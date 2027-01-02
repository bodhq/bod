import type { AllocationModel } from "../hooks/useClassAllocation";

import {
  addDays,
  Button,
  Checkbox,
  ChoiceGroup,
  clampPageOffset,
  DataTable,
  DatePicker,
  DetailSection,
  EmptyState,
  ErrorState,
  FormGrid,
  GroupCheckbox,
  Input,
  MoreRows,
  RecordRow,
  rowLabel,
  Select,
  Stack,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { useSchoolDirectory } from "../../../people/hooks/useSchoolDirectory";
import { limits } from "../contract";

export function AllocationClasses({ m }: { m: AllocationModel }) {
  const { directory, byPerson } = useSchoolDirectory({ teachersOnly: true });
  return (
    <Stack>
      <p>{m.t("allocation.classesHint")}</p>
      {directory.isError && <ErrorState error={directory.error} onRetry={directory.refetch} />}
      <DatePicker
        required
        label={m.t("allocation.period")}
        value={m.date}
        min={m.scope?.interval.start}
        max={m.scope?.interval.end ? addDays(m.scope.interval.end, -1) : undefined}
        onChange={(value) => {
          m.setDate(value);
          m.setStudents([]);
        }}
      />
      <ul className="ui-plain-list">
        {m.classes.map((row) => (
          <RecordRow
            key={row.key}
            title={row.name || m.t("allocation.unnamed")}
            actions={
              <Button
                variant="secondary"
                tone="danger"
                disabled={m.classes.length <= 1}
                onClick={() => m.removeClass(row.key)}
              >
                {m.t("allocation.removeClass")}
              </Button>
            }
          >
            <FormGrid>
              <Input
                required
                label={m.t("allocation.className")}
                value={row.name}
                maxLength={limits.name}
                onChange={(event) =>
                  m.setClasses((rows) =>
                    rows.map((item) =>
                      item.key === row.key ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
              />
              <Input
                label={m.t("allocation.grade")}
                type="number"
                min={limits.minGrade}
                max={limits.maxGrade}
                value={row.grade_level ?? ""}
                onChange={(event) =>
                  m.setClasses((rows) =>
                    rows.map((item) =>
                      item.key === row.key
                        ? {
                            ...item,
                            grade_level: event.target.value ? Number(event.target.value) : null,
                          }
                        : item,
                    ),
                  )
                }
              />
              <Input
                required
                label={m.t("allocation.capacity")}
                type="number"
                min={limits.minCapacity}
                max={limits.maxCapacity}
                value={row.capacity || ""}
                onChange={(event) =>
                  m.setClasses((rows) =>
                    rows.map((item) =>
                      item.key === row.key
                        ? { ...item, capacity: Number(event.target.value) }
                        : item,
                    ),
                  )
                }
              />
              <Select
                searchable
                label={m.t("allocation.teacher")}
                disabled={!directory.isSuccess}
                value={row.class_teacher_id ?? ""}
                onValueChange={(id) =>
                  m.setClasses((rows) =>
                    rows.map((item) =>
                      item.key === row.key ? { ...item, class_teacher_id: id || null } : item,
                    ),
                  )
                }
              >
                <option value="">{m.t("people.blank")}</option>
                {[...byPerson.values()]
                  .filter((person) => person.is_active)
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {[rowLabel(person), person.recordCode.slice(-8)].join(" ")}
                    </option>
                  ))}
              </Select>
            </FormGrid>
          </RecordRow>
        ))}
      </ul>
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={m.classes.length >= limits.classes}
          onClick={m.addClass}
        >
          {m.t("allocation.addClass")}
        </Button>
      </div>
      <p>{m.t("allocation.limits", { classes: limits.classes, students: limits.students })}</p>
    </Stack>
  );
}

export function AllocationStudents({ m }: { m: AllocationModel }) {
  const selected = new Set(m.students.map((row) => row.student_id));
  const editing = m.students.find((row) => row.student_id === m.editing);
  const student = m.candidates.data?.find((row) => row.id === m.editing);
  if (editing)
    return (
      <DetailSection title={student?.name ?? m.t("allocation.student")}>
        <p>{m.t("allocation.rulesHint")}</p>
        <ChoiceGroup
          label={m.t("allocation.allowed")}
          value={editing.allowed_class_keys == null ? "all" : "some"}
          onChange={(value) =>
            m.updateStudent(editing.student_id, {
              allowed_class_keys: value === "all" ? null : m.classes.map((row) => row.key),
            })
          }
          options={[
            { value: "all", label: m.t("allocation.allClasses") },
            { value: "some", label: m.t("allocation.selectedClasses") },
          ]}
        />
        {editing.allowed_class_keys != null && (
          <Stack>
            {m.classes.map((row) => (
              <Checkbox
                key={row.key}
                label={row.name}
                checked={editing.allowed_class_keys?.includes(row.key)}
                onChange={(event) =>
                  m.updateStudent(editing.student_id, {
                    allowed_class_keys: event.target.checked
                      ? [...(editing.allowed_class_keys ?? []), row.key]
                      : (editing.allowed_class_keys ?? []).filter((key) => key !== row.key),
                    selected_class_key:
                      !event.target.checked && editing.selected_class_key === row.key
                        ? null
                        : editing.selected_class_key,
                  })
                }
              />
            ))}
          </Stack>
        )}
      </DetailSection>
    );
  const offset = clampPageOffset(m.offset, m.visible.length, 30);
  const all = m.visible.length > 0 && m.visible.every((row) => selected.has(row.id));
  return (
    <Stack>
      <p>{m.t("allocation.studentHint")}</p>
      <Input
        type="search"
        label={m.t("allocation.search")}
        value={m.search}
        onChange={(event) => {
          m.setSearch(event.target.value);
          m.setOffset(0);
        }}
      />
      <ValueGroup>
        <ValueText>{m.t("allocation.selected", { count: m.students.length })}</ValueText>
        <ValueText>
          {m.t("allocation.limits", { classes: limits.classes, students: limits.students })}
        </ValueText>
      </ValueGroup>
      <GroupCheckbox
        some={m.visible.some((row) => selected.has(row.id))}
        label={m.t("allocation.selectAll")}
        disabled={
          !m.visible.length ||
          (!all && new Set([...selected, ...m.visible.map((row) => row.id)]).size > limits.students)
        }
        checked={all}
        onChange={(event) =>
          m.setStudents((rows) =>
            event.target.checked
              ? [
                  ...rows,
                  ...m.visible
                    .filter((row) => !selected.has(row.id))
                    .map((row) => ({
                      student_id: row.id,
                      allowed_class_keys: null,
                      selected_class_key: null,
                    })),
                ]
              : rows.filter((row) => !m.visible.some((item) => item.id === row.student_id)),
          )
        }
      />
      {m.candidates.error ? (
        <ErrorState error={m.candidates.error} onRetry={() => m.candidates.refetch()} />
      ) : (
        <DataTable
          label={m.t("allocation.studentsStep")}
          rows={m.visible.slice(0, offset + 30)}
          pending={m.candidates.isPending}
          getKey={(row) => row.id}
          columns={[
            {
              key: "student",
              label: m.t("allocation.student"),
              render: (row) => (
                <Checkbox
                  label={row.name}
                  checked={selected.has(row.id)}
                  disabled={!selected.has(row.id) && selected.size >= limits.students}
                  onChange={(event) => m.select(row.id, event.target.checked)}
                />
              ),
            },
            {
              key: "class",
              label: m.t("allocation.destination"),
              render: (row) => {
                const rule = m.students.find((item) => item.student_id === row.id);
                return (
                  <Select
                    aria-label={m.t("allocation.destinationFor", { name: row.name })}
                    value={rule?.selected_class_key ?? ""}
                    disabled={!rule}
                    onValueChange={(value) =>
                      m.updateStudent(row.id, { selected_class_key: value || null })
                    }
                  >
                    <option value="">{m.t("allocation.automatic")}</option>
                    {m.classes
                      .filter(
                        (item) =>
                          rule?.allowed_class_keys == null ||
                          rule.allowed_class_keys.includes(item.key),
                      )
                      .map((item) => (
                        <option key={item.key} value={item.key}>
                          {item.name}
                        </option>
                      ))}
                  </Select>
                );
              },
            },
          ]}
          actions={(row) => (
            <Button
              variant="secondary"
              aria-label={m.t("allocation.rulesFor", { name: row.name })}
              disabled={!selected.has(row.id)}
              onClick={() => m.setEditing(row.id)}
            >
              {m.t("allocation.rules")}
            </Button>
          )}
        />
      )}
      {!m.candidates.isPending && !m.candidates.isError && !m.visible.length && (
        <EmptyState title={m.t("allocation.empty")} />
      )}
      <MoreRows offset={offset} pageSize={30} total={m.visible.length} onChange={m.setOffset} />
    </Stack>
  );
}
