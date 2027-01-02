import type { ComponentType } from "react";
import type { ImpactView } from "./classes/impacts/components/EnrollmentImpacts";
import type { ChannelChoiceProps, LessonChoiceProps } from "./people/context-choice-contracts";

declare module "@bod/core" {
  interface ModuleExtensions {
    "records.lesson-choice": ComponentType<LessonChoiceProps>;
    "records.channel-choice": ComponentType<ChannelChoiceProps>;
    "records.channel-link": ComponentType<{ id: string }>;
    "school.enrollment-impact.assignments": ImpactView;
    "school.enrollment-impact.calendar": ImpactView;
    "school.enrollment-impact.forms": ImpactView;
    "school.enrollment-impact.timetable": ImpactView;
  }
}

export type { EnrollmentImpactProps } from "./classes/impacts/components/EnrollmentImpacts";
export type { GroupContext } from "./groups/membership";
export type { ChannelChoiceProps, LessonChoiceProps } from "./people/context-choice-contracts";

export { EnrollmentImpactReview } from "./classes/impacts/components/EnrollmentImpactReview";
export { EnrollmentImpactStudents } from "./classes/impacts/components/EnrollmentImpactStudents";
export { resolveChild } from "./families/child-selection";
export { ChildPicker } from "./families/components/ChildPicker";
export { useChildren } from "./families/hooks/useChildren";
export { schoolQueries } from "./families/queries";
export { PlanningGroups } from "./groups/components/PlanningGroups";
export {
  groupCategory,
  groupClassNames,
  groupMembers,
  groupScopeIds,
  sharedStudents,
} from "./groups/membership";
export { myRecordsQuery } from "./identity/api";
export { RecipientPicker } from "./people/components/RecipientPicker";
export {
  TeachingContextForm,
  useTeachingContextChoices,
} from "./people/components/TeachingContextForm";
export {
  recipientDirectoryKey,
  useRecipientDirectory,
  useRecipientPreview,
} from "./people/hooks/useRecipientDirectory";
export { useRosterAccounts, useRosterGroups } from "./people/hooks/useRosterGroups";
export { useTeachingChoices } from "./people/hooks/useTeachingChoices";
export { TeacherQualifications } from "./qualifications/views/TeacherQualifications";
export { schoolRole } from "./workspace/roles";
export { SchoolYearScope } from "./years/components/SchoolYearScope";
