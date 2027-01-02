import type { RefObject } from "react";

import { SearchX } from "lucide-react";

import { ClearFiltersButton } from "../actions/ClearFiltersButton";
import { EmptyState } from "./EmptyState";

// jen pro prazdny vysledek filtru, pro prazdnou agendu pouzij EmptyState
export function NoResults({
  title,
  description,
  clearLabel,
  onClear,
  searchRef,
}: {
  title: string;
  description?: string;
  clearLabel: string;
  onClear: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <EmptyState
      icon={<SearchX />}
      title={title}
      description={description}
      action={
        <ClearFiltersButton
          onClick={() => {
            onClear();
            searchRef.current?.focus();
          }}
        >
          {clearLabel}
        </ClearFiltersButton>
      }
    />
  );
}
