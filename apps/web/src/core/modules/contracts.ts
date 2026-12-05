import type { ResourceDefinition, WorkflowDefinition } from "@/core/records/types";
import type { BreadcrumbItem, NavigationItem } from "@/core/shell/navigation";

export interface ModuleDefinition {
  id: string;
  navigation: NavigationItem;
  resources: ResourceDefinition[];
  workflows: WorkflowDefinition[];
  canAccess: (can: (permission: string) => boolean, role?: string | null) => boolean;
  breadcrumbs?: (
    pathname: string,
    params: URLSearchParams,
    resources: ResourceDefinition[],
    can: (permission: string) => boolean,
    role?: string | null,
  ) => BreadcrumbItem[];
}
