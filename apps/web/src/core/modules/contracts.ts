import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ComponentType } from "react";
import type { ResourceDefinition, WorkflowDefinition } from "@/core/records/types";
import type { BreadcrumbItem, NavigationItem } from "@/core/shell/navigation";

export interface LessonDetailProps {
  lesson: ScheduleLesson;
  student: string;
  schedule: ScheduleLesson[];
}
export interface ModuleDefinition {
  id: string;
  navigation: NavigationItem;
  resources: ResourceDefinition[];
  workflows: WorkflowDefinition[];
  canAccess: (can: (permission: string) => boolean, role?: string | null) => boolean;
  lessonDetail?: ComponentType<LessonDetailProps>;
  breadcrumbs?: (
    pathname: string,
    params: URLSearchParams,
    resources: ResourceDefinition[],
    can: (permission: string) => boolean,
    role?: string | null,
  ) => BreadcrumbItem[];
}
