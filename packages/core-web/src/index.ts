export type { ApiError } from "./api/api-errors";
export type { User } from "./auth/api";
export type { FrontendModule, ModuleDefinition } from "./modules/contracts";
export type { RecordScope } from "./records/scope";
export type { ResourceDefinition, Row, WorkflowDefinition } from "./records/types";
export type { BreadcrumbItem } from "./shell/navigation";

export { createAccount } from "./access/api";
export { IssuedCredentials } from "./access/components/IssuedCredentials";
export { default as AccessView } from "./access/views/AccessView";
export { default as AppearanceView } from "./account/views/AppearanceView";
export { default as ProfileView } from "./account/views/ProfileView";
export { default as SecurityView } from "./account/views/SecurityView";
export { isUnauthenticated } from "./api/api-errors";
export { apiClient } from "./api/client";
export { collectPages, PAGE_SIZE } from "./api/pagination";
export { apiData, apiVoid } from "./api/result";
export { getMe } from "./auth/api";
export { AuthProvider } from "./auth/components/AuthProvider";
export { refreshAuthUser } from "./auth/session";
export { useAuthStore, useAuthUser } from "./auth/store";
export { default as LoginView } from "./auth/views/LoginView";
export { useQueryValue } from "./hooks/useQueryValue";
export { useUnsavedChanges } from "./hooks/useUnsavedChanges";
export { ExtensionProvider, useExtension } from "./modules/extensions";
export { AppProviders } from "./providers";
export { QueryProvider } from "./query";
export {
  listAllRows,
  listRows,
  patchRow,
  removeRow,
  request,
  resourcePath,
  workspaceKey,
} from "./records/api";
export { RecordCatalogProvider, useRecordCatalog } from "./records/catalog";
export { RecordDialog } from "./records/components/RecordDialog";
export { RelatedRecords } from "./records/components/RelatedRecords";
export { ResourceManager } from "./records/components/ResourceManager";
export { ResourceWorkspace } from "./records/components/ResourceWorkspace";
export { WorkflowDialog } from "./records/components/WorkflowDialog";
export { field } from "./records/fields";
export { rowLabel, shortId, valueLabels } from "./records/format";
export { usePermissions, useReferenceNames, useWorkspaceRefresh } from "./records/hooks";
export { useRecordData, useRecordQuery } from "./records/hooks/useRecordData";
export { recordQueries } from "./records/queries";
export { defineResource } from "./records/resource";
export {
  RecordScopeProvider,
  ReferenceOptionsProvider,
  ReferenceScopeProvider,
  useRecordScope,
} from "./records/scope";
export { BrowserRouter, Link, usePathname, useRouter, useSearchParams } from "./routing";
export { searchText } from "./search";
export { AppShell } from "./shell/AppShell";
export { HOME_NAVIGATION, navigationTitle } from "./shell/navigation";
export { DateBadge } from "./time/DateBadge";
export { DayNavigator } from "./time/DayNavigator";
export {
  addDays,
  dateLabel,
  isSchoolDate,
  monday,
  schoolDay,
  timeLabel,
  today,
} from "./time/school";
export { useSchoolClock, useSchoolDay } from "./time/useSchoolClock";
export { Button, ButtonLink } from "./ui/actions/Button";
export { Badge, BadgeGroup } from "./ui/feedback/Badge";
export { EmptyState } from "./ui/feedback/EmptyState";
export { ErrorState } from "./ui/feedback/ErrorState";
export { LoadingState } from "./ui/feedback/LoadingState";
export { SaveStatus } from "./ui/feedback/SaveStatus";
export { toast } from "./ui/feedback/toast";
export { Toaster } from "./ui/feedback/toast/Toaster";
export { Checkbox } from "./ui/forms/Checkbox";
export { ChoiceGroup } from "./ui/forms/ChoiceGroup";
export { FormActions } from "./ui/forms/FormActions";
export { Input } from "./ui/forms/Input";
export { Select } from "./ui/forms/Select";
export { Slider } from "./ui/forms/Slider";
export { Textarea } from "./ui/forms/Textarea";
export { ModuleLayout, ModuleToolbar, PageHeader } from "./ui/layout/Page";
export { Panel, PanelHeader } from "./ui/layout/Panel";
export { StepProgress } from "./ui/navigation/StepProgress";
export { ViewSwitcher } from "./ui/navigation/ViewSwitcher";
export { useConfirm } from "./ui/overlays/ConfirmProvider";
export { Dialog } from "./ui/overlays/Dialog";
export { Distribution, Quantity } from "./ui/visuals/Quantity";

export interface TranslationCatalogs {
  core: typeof import("./i18n/messages").cs;
}
export type { MessageShape } from "./i18n/messages";
export type { Locale, MessageReference } from "./i18n/runtime";

export { registerTranslations, useTranslation } from "./i18n/runtime";
