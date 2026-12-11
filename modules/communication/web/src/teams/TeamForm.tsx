import type { TeamRead } from "@bod/api-client";

import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  ErrorState,
  Input,
  LoadingState,
  Select,
  today,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { RecipientPicker, schoolRole, useTeachingChoices } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { teamApi, useTeamActions } from "./api";

export function TeamForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (team: TeamRead) => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const actions = useTeamActions();
  const [values, set] = useState({
    name: "",
    kind: "project" as "project" | "teaching",
    course: "",
    date: today(),
    selectionMade: false,
    memberIds: [] as string[],
  });
  const choices = useTeachingChoices(values.date, schoolRole(user) === "teacher");
  const course = choices.data?.find(
    (row) => `${row.group_id}:${row.subject_id}:${row.school_year_id}` === values.course,
  );
  const preview = useQuery({
    queryKey: ["communication", "teaching-team-preview", values.course, values.date],
    queryFn: async ({ signal }) => {
      const first = await teamApi.preview(
        course?.school_year_id ?? "",
        course?.group_id ?? "",
        course?.subject_id ?? "",
        values.date,
        0,
        signal,
      );
      const students = [...first.students];
      for (let offset = first.students.length; offset < first.total; ) {
        const page = await teamApi.preview(
          course?.school_year_id ?? "",
          course?.group_id ?? "",
          course?.subject_id ?? "",
          values.date,
          offset,
          signal,
        );
        if (page.preview_revision !== first.preview_revision)
          throw new Error(t("teamRosterChanged"));
        if (!page.students.length) break;
        students.push(...page.students);
        offset += page.students.length;
      }
      return { ...first, students };
    },
    enabled: values.kind === "teaching" && !!course,
  });
  const teachingMembers = values.selectionMade
    ? values.memberIds
    : (preview.data?.students ?? [])
        .filter((row) => row.account_active && row.suggested)
        .map((row) => row.user_id);
  return (
    <CommandForm
      title={t("newTeam")}
      values={values}
      onClose={onClose}
      onSaved={(result) => onCreated(result as TeamRead)}
      submitLabel={t("createTeam")}
      disabled={
        !values.name.trim() ||
        (values.kind === "teaching" &&
          (!course || !preview.isSuccess || preview.isFetching || teachingMembers.length > 100))
      }
      onSubmit={() =>
        actions.create({
          name: values.name.trim(),
          kind: values.kind,
          member_ids: values.kind === "project" ? values.memberIds : teachingMembers,
          ...(values.kind === "teaching" && course
            ? {
                school_year_id: course.school_year_id,
                group_id: course.group_id,
                subject_id: course.subject_id,
                context_date: values.date,
              }
            : {}),
        })
      }
    >
      <Input
        label={t("name")}
        value={values.name}
        maxLength={200}
        required
        onChange={(event) => set({ ...values, name: event.target.value })}
      />
      {schoolRole(user) === "teacher" && choices.allowed && (
        <ChoiceGroup
          label={t("teamKind")}
          value={values.kind}
          onChange={(kind) => set({ ...values, kind })}
          options={[
            { value: "project", label: t("projectTeam") },
            { value: "teaching", label: t("teachingTeam") },
          ]}
        />
      )}
      {values.kind === "project" ? (
        <RecipientPicker
          label={t("members")}
          value={values.memberIds}
          onChange={(memberIds) => set({ ...values, memberIds })}
          excludeIds={user ? [user.id] : []}
        />
      ) : (
        <>
          <DatePicker
            label={t("teamRosterDate")}
            required
            value={values.date}
            onChange={(date) => set({ ...values, date, selectionMade: false, memberIds: [] })}
          />
          {choices.isPending ? (
            <LoadingState />
          ) : choices.isError ? (
            <ErrorState error={choices.error} onRetry={choices.refetch} />
          ) : (
            <Select
              searchable
              label={t("teachingCourse")}
              required
              value={values.course}
              onValueChange={(course) =>
                set({ ...values, course, selectionMade: false, memberIds: [] })
              }
            >
              <option value="">{t("chooseCourse")}</option>
              {choices.data?.map((row) => (
                <option
                  key={`${row.group_id}:${row.subject_id}:${row.school_year_id}`}
                  value={`${row.group_id}:${row.subject_id}:${row.school_year_id}`}
                >
                  {row.group_name}
                  {", "}
                  {row.subject_name}
                  {", "}
                  {row.school_year_name}
                </option>
              ))}
            </Select>
          )}
          {preview.isFetching ? (
            <LoadingState />
          ) : preview.isError ? (
            <ErrorState error={preview.error} onRetry={preview.refetch} />
          ) : (
            preview.data && (
              <div className="ui-stack">
                <p>{t("teamStudentCount", { count: preview.data.proposed_member_count })}</p>
                <p>{t("teamRosterHint")}</p>
                {preview.data.selection_required && <p>{t("teamRosterTooLarge")}</p>}
                {preview.data.students.map((person) => (
                  <Checkbox
                    key={person.user_id}
                    label={person.name}
                    disabled={!person.account_active}
                    checked={teachingMembers.includes(person.user_id)}
                    onChange={(event) =>
                      set({
                        ...values,
                        selectionMade: true,
                        memberIds: event.target.checked
                          ? [...teachingMembers, person.user_id]
                          : teachingMembers.filter((id) => id !== person.user_id),
                      })
                    }
                  />
                ))}
              </div>
            )
          )}
        </>
      )}
    </CommandForm>
  );
}
