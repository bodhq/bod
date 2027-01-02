export { AccentChoice } from "./appearance/components/AccentChoice";
export { EntryPreview } from "./auth/components/EntryPreview";

import type { CoreExtensions } from "./modules/extension-types";

export type { ApiError } from "./api/api-errors";
export type { User } from "./auth/api";
export type { FrontendModule, ModuleDefinition } from "./modules/contracts";
export type { RecordScope } from "./records/scope";
export type {
  FieldDefinition,
  RecordControlProps,
  ResourceDefinition,
  Row,
  WorkflowDefinition,
} from "./records/types";
export type { BreadcrumbItem } from "./shell/navigation";
export type { BadgeKind } from "./ui/feedback/Badge";

export { AppProviders } from "./AppProviders";
export { createAccount } from "./access/api";
export { type AccountChoice, ActiveAccountSearch } from "./access/components/ActiveAccountSearch";
export { IssuedCredentials } from "./access/components/IssuedCredentials";
export { accountIdentityQuery, useAccountIdentity } from "./access/hooks/useAccountIdentity";
export { avatarAccept } from "./account/avatar-policy";
export {
  AccountMessageAction,
  type AccountMessageProps,
} from "./account/components/AccountMessageAction";
export { AvatarCropDialog } from "./account/components/AvatarCropDialog";
export { AccountPage } from "./account/layout/AccountPage";
export { accountPaths } from "./account/navigation";
export { AccessView, AppearanceView, ProfileView, SecurityView, SystemView } from "./account/views";
export { isUnauthenticated, isUncertainCommandError, localizedApiError } from "./api/api-errors";
export { apiClient } from "./api/client";
export { useCollectionSeries } from "./api/hooks/useCollectionSeries";
export {
  assertCommandSession,
  getCommandStatus,
  useCommandSender,
  useCommandSession,
  useDomainCommand,
} from "./api/hooks/useDomainCommand";
export { usePagedCollection } from "./api/hooks/usePagedCollection";
export { usePagedRows, usePageSeries } from "./api/hooks/usePageSeries";
export { collectPages, maxPageSize, PAGE_SIZE } from "./api/pagination";
export { QueryProvider } from "./api/QueryProvider";
export { apiData, apiNullableData, apiVoid } from "./api/result";
export { useOverviewClockMode, useSetOverviewClockMode } from "./appearance/preferences";
export { getMe } from "./auth/api";
export { AuthScene } from "./auth/components/AuthFrame";
export { AuthProvider } from "./auth/components/AuthProvider";
export { usePermissions } from "./auth/hooks/usePermissions";
export { useSessionCheck } from "./auth/hooks/useSessionCheck";
export { useRoleLabel } from "./auth/roles";
export { authPaths } from "./auth/routes";
export { refreshAuthUser } from "./auth/session";
export { personIdFor, useAuthStore, useAuthUser } from "./auth/store";
export { default as LoginView } from "./auth/views/LoginView";
export { useDiscardChanges, useDiscardGuard } from "./hooks/useDiscardChanges";
export { usePageReturn } from "./hooks/usePageReturn";
export { useQueryValue } from "./hooks/useQueryValue";
export { useUnsavedChanges } from "./hooks/useUnsavedChanges";
export { AttachmentPreview } from "./media/components/AttachmentPreview";
export {
  AttachmentPicker,
  AttachmentQueue,
  useMediaSelection,
} from "./media/components/AttachmentQueue";
export {
  AttachmentButton,
  AttachmentDialog,
  Attachments,
  RecordAttachments,
} from "./media/components/Attachments";
export { StoredAttachments } from "./media/components/StoredAttachments";
export { readDelimited } from "./media/delimited";
export { useAttachmentList } from "./media/hooks/useAttachments";
export { useAttachmentUploads } from "./media/hooks/useAttachmentUploads";
export { type PluginCatalog, pluginCatalogQuery } from "./modules/catalog";
export { ExtensionProvider, useExtension } from "./modules/extensions";
export { modulePage } from "./modules/module-page";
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
export { CommandDialog } from "./records/components/CommandDialog";
export { CommandForm } from "./records/components/CommandForm";
export {
  FormNavigation,
  useFormNavigation,
  useFormState,
} from "./records/components/FormNavigation";
export { RecordDialog } from "./records/components/RecordDialog";
export { RecordPicker } from "./records/components/RecordPicker";
export {
  RecordShareButton,
  type RecordShareProps,
  type RecordSourceChoiceProps,
  type RecordSourceOption,
} from "./records/components/RecordShareButton";
export { RecordSourceSelect } from "./records/components/RecordSourceSelect";
export { RelatedRecords } from "./records/components/RelatedRecords";
export { ResourceManager } from "./records/components/ResourceManager";
export { ResourceWorkspace } from "./records/components/ResourceWorkspace";
export { WorkflowDialog } from "./records/components/WorkflowDialog";
export { field } from "./records/fields";
export { rowLabel, shortId, valueLabels } from "./records/format";
export { useDraftSave } from "./records/hooks/useDraftSave";
export { useRecordData, useRecordQuery } from "./records/hooks/useRecordData";
export { useRecordOptions } from "./records/hooks/useRecordOptions";
export { useReferenceNames } from "./records/hooks/useReferenceNames";
export { useRemoveRecord } from "./records/hooks/useRemoveRecord";
export { useResourceSelection } from "./records/hooks/useResourceSelection";
export { useWorkspaceRefresh } from "./records/hooks/useWorkspaceRefresh";
export { recordQueries } from "./records/queries";
export { requireValue } from "./records/require-value";
export { defineResource } from "./records/resource";
export {
  RecordScopeProvider,
  ReferenceOptionsProvider,
  ReferenceScopeProvider,
  useRecordScope,
} from "./records/scope";
export { BrowserRouter, Link, usePathname, useRouter, useSearchParams } from "./routing";
export { HistoryGuard } from "./routing/HistoryGuard";
export { AppShell } from "./shell/components/AppShell";
export { HOME_NAVIGATION, navigationTitle } from "./shell/navigation";
export { SchoolConfigurationProvider } from "./system/components/SchoolConfigurationProvider";
export { schoolTimeZone } from "./system/runtime";
export { DateBadge } from "./time/components/DateBadge";
export { DateText, IntervalText } from "./time/components/DateText";
export { DayNavigator } from "./time/components/DayNavigator";
export { DayPages } from "./time/components/DayPages";
export { DayStrip } from "./time/components/DayStrip";
export { PeriodNavigator } from "./time/components/PeriodNavigator";
export { useSchoolClock, useSchoolDay } from "./time/hooks/useSchoolClock";
export {
  addDays,
  dateLabel,
  isSchoolDate,
  localInstant,
  monday,
  schoolDay,
  schoolInstant,
  timeLabel,
  today,
} from "./time/school";
export { ActionList } from "./ui/actions/ActionList";
export { Button, ButtonLink } from "./ui/actions/Button";
export { bindButtonInteractions } from "./ui/actions/button-interactions";
export { CancelButton } from "./ui/actions/CancelButton";
export { ClearFiltersButton } from "./ui/actions/ClearFiltersButton";
export { CreateButton } from "./ui/actions/CreateButton";
export { DragHandle } from "./ui/actions/DragHandle";
export { type RowAction, RowActionItems, RowActions } from "./ui/actions/RowActions";
export { usePointerDrag } from "./ui/actions/usePointerDrag";
export { BrandHeader } from "./ui/brand/BrandHeader";
export { GlassBand } from "./ui/brand/GlassBand";
export { GlassClock } from "./ui/brand/GlassClock";
export { Logo } from "./ui/brand/Logo";
export { Avatar } from "./ui/feedback/Avatar";
export { Badge, BadgeGroup } from "./ui/feedback/Badge";
export { EmptyState } from "./ui/feedback/EmptyState";
export { ErrorState } from "./ui/feedback/ErrorState";
export { InlineNotice } from "./ui/feedback/InlineNotice";
export { LoadingState } from "./ui/feedback/LoadingState";
export { NoResults } from "./ui/feedback/NoResults";
export { ProfileCard, ProfilePreview } from "./ui/feedback/ProfilePreview";
export { ProgressMeter } from "./ui/feedback/ProgressMeter";
export { RecoveryContent, RecoveryPage } from "./ui/feedback/RecoveryPage";
export { SaveStatus } from "./ui/feedback/SaveStatus";
export { Skeleton } from "./ui/feedback/Skeleton";
export { toast } from "./ui/feedback/toast";
export { Toaster } from "./ui/feedback/toast/Toaster";
export { useActionFeedback } from "./ui/feedback/useActionFeedback";
export { Checkbox, GroupCheckbox } from "./ui/forms/Checkbox";
export { ChoiceGroup } from "./ui/forms/ChoiceGroup";
export { FileInput } from "./ui/forms/FileInput";
export { FormActions, SaveBar } from "./ui/forms/FormActions";
export { FormFeedback } from "./ui/forms/FormFeedback";
export { Input } from "./ui/forms/Input";
export { AnswerOptions, QuestionWorkspace } from "./ui/forms/QuestionWorkspace";
export { Select } from "./ui/forms/Select";
export { SelectionButton } from "./ui/forms/SelectionButton";
export { PlotRange, Slider } from "./ui/forms/Slider";
export { Switch, SwitchField } from "./ui/forms/Switch";
export { Textarea } from "./ui/forms/Textarea";
export { ContentColumns } from "./ui/layout/ContentColumns";
export { FormGrid } from "./ui/layout/FormGrid";
export { useContainerMatch } from "./ui/layout/hooks/useContainerMatch";
export { MasterDetail, WorkspaceHeader } from "./ui/layout/MasterDetail";
export { ModuleLayout, Page, PageHeader } from "./ui/layout/Page";
export { PaneItem } from "./ui/layout/PaneItem";
export { ItemTitle, Panel, PanelBoundary, PanelHeader, PanelToolbar } from "./ui/layout/Panel";
export { resetPageScroll } from "./ui/layout/page-scroll";
export { SelectionList } from "./ui/layout/SelectionList";
export { SettingRow, SettingsBrowser, SettingsList } from "./ui/layout/Settings";
export { TaskPage } from "./ui/layout/TaskPage";
export { ValueGroup, ValueText } from "./ui/layout/ValueText";
export { observeBarHeight } from "./ui/layout/viewport";
export { motionReduced, playMotion } from "./ui/motion";
export { type PageCommand, usePageCommands } from "./ui/navigation/commands";
export { LoadMore, type LoadMoreProps, MoreRows } from "./ui/navigation/LoadMore";
export { matchesNavigationPath } from "./ui/navigation/NavList";
export { StepProgress } from "./ui/navigation/StepProgress";
export { observeScrollEdges, useScrollEdges } from "./ui/navigation/scroll-edges";
export { useActiveNavigation } from "./ui/navigation/useActiveNavigation";
export { ViewSwitcher } from "./ui/navigation/ViewSwitcher";
export { useConfirm } from "./ui/overlays/ConfirmProvider";
export { contextSurface } from "./ui/overlays/context-menu";
export { DetailPopover } from "./ui/overlays/DetailPopover";
export { Dialog } from "./ui/overlays/Dialog";
export { DialogActions } from "./ui/overlays/DialogActions";
export { Popover } from "./ui/overlays/Popover";
export { Tooltip } from "./ui/overlays/Tooltip";
export { useOverlayPresence } from "./ui/overlays/useOverlayPresence";
export { searchText, textMatcher } from "./ui/search";
export { QrCode } from "./ui/visuals/QrCode";
export { Distribution, Quantity } from "./ui/visuals/Quantity";

export interface ModuleExtensions extends CoreExtensions {}

export interface TranslationCatalogs {
  core: typeof import("./i18n").cs;
}

export type { Locale, MessageReference } from "./i18n/runtime";
export type { NotificationPresentation } from "./notifications/presentation";

export { MfaRecoveryView, MfaView } from "./account/views/MfaView";
export { queryContent, recentListOptions } from "./api/query-content";
export { PasswordResetView } from "./auth/views/PasswordResetView";
export { downloadCsv, downloadText } from "./files/export";
export { type MessageShape, mergeMessages } from "./i18n/catalog";
export { formatLocale, standaloneLabel } from "./i18n/languages";
export { i18n, registerTranslations, useTranslation } from "./i18n/runtime";
export {
  appendMediaFiles,
  mediaAccept,
  mediaImageAccept,
  uploadMediaFile,
  validMediaFile,
} from "./media/upload";
export { useWorkOverview } from "./notifications/hooks/useWorkOverview";
export { NotificationsView } from "./notifications/views/NotificationsView";
export { ResourceLoading } from "./records/components/ResourceLoading";
export {
  AsyncContent,
  AsyncList,
  type ContentState,
  type ContentValue,
} from "./ui/feedback/AsyncContent";
export { CountIndicator } from "./ui/feedback/CountIndicator";
export { AgendaMonth, agendaPeriod, daysInPeriod, monthRange } from "./ui/forms/AgendaMonth";
export { ChoicePicker, type PickerChoice } from "./ui/forms/ChoicePicker";
export { DatePicker } from "./ui/forms/DatePicker";
export { DateRangePicker, type DateRangeValue } from "./ui/forms/DateRangePicker";
export { DateTimePicker, TimePicker } from "./ui/forms/DateTimePicker";
export { DateTimeRangePicker, TimeRangePicker } from "./ui/forms/DateTimeRangePicker";
export { EmojiPicker } from "./ui/forms/EmojiPicker";
export { ReactionButton } from "./ui/forms/ReactionButton";
export { ReactionPicker } from "./ui/forms/ReactionPicker";
export { SelectionBar } from "./ui/forms/SelectionBar";
export { SelectionPicker } from "./ui/forms/SelectionPicker";
export { DataTable, type DataTableColumn } from "./ui/layout/DataTable";
export { DetailHeader, DetailList, DetailSection } from "./ui/layout/Detail";
export { DisclosureButton, DisclosureSummary } from "./ui/layout/DisclosureSummary";
export { Inline, Stack, SupportingText } from "./ui/layout/Flow";
export { InfoSection } from "./ui/layout/InfoSection";
export { MessageBubble } from "./ui/layout/MessageBubble";
export { DataRow, RecordRow } from "./ui/layout/RecordRow";
export { InlineText, TextContent } from "./ui/layout/TextContent";
export { TimelineMarker } from "./ui/layout/TimelineMarker";
export { ListWorkspaceLoading, WorkspaceLoading } from "./ui/layout/WorkspaceLoading";
export { BackButton } from "./ui/navigation/BackButton";
export { useDisclosureDismiss } from "./ui/navigation/hooks/useDisclosureDismiss";
export { InfoButton } from "./ui/navigation/InfoButton";
export { SectionLink } from "./ui/navigation/Link";
export {
  CustomizeButton,
  NavigationButton,
  NavigationLink,
} from "./ui/navigation/NavigationButton";
export { type NavItem, NavList } from "./ui/navigation/NavList";
export { clampPageOffset, Pagination, pageIndex } from "./ui/navigation/Pagination";
export { SubNavigation } from "./ui/navigation/SubNavigation";
export { canPrefetch, useLinkIntent } from "./ui/navigation/useLinkIntent";
export { ActionDropdown, ActionMenu, CopyMenuAction, MenuAction } from "./ui/overlays/ActionMenu";
export { drawerTracks, type PanelTrack, usePanelMotion } from "./ui/panel-motion";
