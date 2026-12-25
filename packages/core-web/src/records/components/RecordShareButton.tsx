import type { ReactNode } from "react";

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

// pro sdileni odkazu na zaznam, pristupova prava se tim nemeni.
export function RecordShareButton(props: RecordShareProps) {
  const Share = useExtension("records.share");
  return Share ? <Share {...props} /> : null;
}
