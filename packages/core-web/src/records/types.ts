import type { ComponentType } from "react";
import type { ButtonProps } from "../ui/actions/Button";

export type ReferenceLabels = Record<string, Record<string, string>>;
export type Row = Record<string, unknown>;
export type RecordValueFormatter = (field: FieldDefinition, value: unknown, row?: Row) => string;

export interface RecordValue {
  label: string;
  description?: string;
  tone?: ButtonProps["tone"] | "neutral";
}

export interface RecordControlProps {
  label: string;
  value: unknown;
  onChange?: (value: unknown) => void;
}

export interface FieldDefinition {
  control?: ComponentType<RecordControlProps>;
  name: string;
  label: string;
  type: string;
  required: boolean;
  nullable: boolean;
  exclusiveEnd?: boolean;
  patchOnly?: boolean;
  defaultValue?: string | number | boolean;
  options?: string[];
  optionLabels?: Record<string, string>;
  searchable?: boolean;
  optionTones?: Partial<Record<string, ButtonProps["tone"]>>;
  reference?: string;
  referenceKey?: "person_id";
  maxLength?: number;
  min?: number;
  max?: number;
}

export interface ResourceDefinition {
  icon?: typeof List;
  id: string;
  module: string;
  title: string;
  createLabel?: string;
  canCreate?: boolean;
  isLocked?: (row: Row) => boolean;
  canDelete?: (row: Row) => boolean;
  canEditField?: (row: Row, field: FieldDefinition) => boolean;
  description?: string;
  emptyTitle?: string;
  path: string;
  itemPath: string;
  detailFromList?: boolean;
  permission: string;
  keys: string[];
  fields: FieldDefinition[];
  readFields: FieldDefinition[];
  listFields?: string[];
  labelReferences?: string[];
  getCategory?: (row: Row, references: ReferenceLabels) => string | undefined;
  getLabel?: (row: Row, references?: ReferenceLabels) => string;
  getValue?: (field: FieldDefinition, row: Row) => RecordValue | undefined;
  patchFields: string[];
  parseCreate: (value: Row) => Row;
  parsePatch?: (value: Row) => Row;
  preparePatch?: (value: Row, previous: Row) => Row;
}

export type RecordActionTone = ButtonProps["tone"] | ((values: Row) => ButtonProps["tone"]);

export interface WorkflowDefinition {
  tone?: RecordActionTone;
  id: string;
  resourceId?: string;
  isAvailable?: (row: Row) => boolean;
  allowReadOnly?: boolean;
  defaults?: (row: Row) => Row;
  title: string;
  path: string;
  method: "post" | "put";
  permission: string;
  description: string;
  fields: FieldDefinition[];
  parse: (value: Row) => Row;
}

import type { List } from "lucide-react";
