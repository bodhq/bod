import type { ModuleExtensions } from "../index";
import type { ResourceDefinition, WorkflowDefinition } from "../records/types";
import type { BreadcrumbItem, NavigationItem } from "../shell/navigation";

export interface ModuleDefinition {
  id: string;
  loading: import("react").ComponentType;
  audience?: (user: import("../auth/api").User | null) => string | null | undefined;
  permissionNotes?: Record<
    string,
    { unless?: string; message: import("../i18n/runtime").MessageReference }
  >;
  roleLabels?: Record<string, import("../i18n/runtime").MessageReference>;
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

export interface FrontendModule extends ModuleDefinition {
  pages: { path: string; component: import("react").ComponentType }[];
  provider?: import("react").ComponentType<{ children: import("react").ReactNode }>;
  extensionVersion?: 1;
  extensions?: Partial<ModuleExtensions>;
}
