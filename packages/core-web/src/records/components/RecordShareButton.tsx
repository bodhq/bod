import type { ComponentType, ReactNode } from "react";

import { useExtension } from "../../modules/extensions";

export interface RecordShareProps {
  sourceType: string;
  sourceId: string;
  title: string;
  description?: string;
  status?: string;
  isOwner?: boolean;
}

export type RecordSourceOption = Pick<
  RecordShareProps,
  "sourceId" | "title" | "description" | "status" | "isOwner"
>;

export interface RecordSourceChoiceProps {
  sourceIds: readonly string[];
  label: string;
  icon?: ReactNode;
  value: string;
  onChange: (record: RecordSourceOption | null) => void;
}

export function RecordShareButton(props: RecordShareProps) {
  const Share = useExtension<ComponentType<RecordShareProps>>("records.share");
  return Share ? <Share {...props} /> : null;
}
