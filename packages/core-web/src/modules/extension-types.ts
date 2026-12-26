import type { UserRead } from "@bod/api-client/types.gen";
import type { ComponentType, ReactNode } from "react";
import type { AccountMessageProps } from "../account/components/AccountMessageAction";
import type { MessageReference } from "../i18n/runtime";
import type { NotificationPresentation } from "../notifications/presentation";
import type {
  RecordShareProps,
  RecordSourceChoiceProps,
} from "../records/components/RecordShareButton";

export interface HostExtensions {
  "access.role-contexts": { value: string; label: string }[];
  "access.default-roles": string[];
  "access.role-labels": Record<string, { title: string; translation?: MessageReference }>;
  "access.permission-notes": { code: string; unless?: string; message: MessageReference }[];
  "access.permission-groups": Record<string, string>;
  "notifications.presentation": NotificationPresentation;
}

export interface CoreExtensions {
  "system.import-profiles": ComponentType<{
    coreVersion: string;
    activeModules: readonly string[];
  }>;
  "access.audit-titles": Record<string, MessageReference>;
  "access.account-actions": ComponentType<{ account: UserRead }>;
  "access.correction-events": Record<string, readonly string[]>;
  "access.role-help": ComponentType<{ context: string; permissions: string[] }>;
  "account.direct-message": ComponentType<AccountMessageProps>;
  "records.share": ComponentType<RecordShareProps>;
  [key: `records.source-choice.${string}`]: ComponentType<RecordSourceChoiceProps>;
  [key: `records.link.${string}`]: (id: string, role?: string | null) => string;
  [key: `records.preview.${string}`]: ComponentType<{ sourceId: string; children: ReactNode }>;
}
