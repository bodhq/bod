import type { PersonChoice } from "@bod/api-client";

import {
  Button,
  Checkbox,
  DetailSection,
  ErrorState,
  LoadingState,
  NavigationButton,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { peopleQueries } from "../api";
import { PersonCode } from "./PersonCode";

export function usePersonMatches(
  first: string,
  last: string,
  purpose: "registry" | "people",
  enabled: boolean,
) {
  const query = useQuery(peopleQueries.matches(first.trim(), last.trim(), purpose, enabled));
  const [decision, decide] = useState<{ key: string; personId?: string }>();
  const key = JSON.stringify([
    first,
    last,
    query.data?.map((row) => [row.person_id, row.revision]),
  ]);
  const selected =
    key === decision?.key
      ? query.data?.find((row) => row.person_id === decision.personId)
      : undefined;
  return {
    query,
    selected,
    accepted: decision?.key === key && !decision.personId,
    choose: (personId?: string) => decide({ key, personId }),
    reset: () => decide(undefined),
    ready:
      !enabled ||
      (query.isSuccess &&
        !query.isFetching &&
        (!query.data.length || (decision?.key === key && (!decision.personId || !!selected)))),
  };
}

// pro mozne shody osob, vyzaduj kontrolu pred spojenim.
export function PersonMatches({
  model,
  open,
  register = false,
  canRegister = false,
}: {
  model: ReturnType<typeof usePersonMatches>;
  open: (row: PersonChoice) => void;
  register?: boolean;
  canRegister?: boolean;
}) {
  const { t } = useTranslation("school");
  const { query } = model;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (query.isFetching) return <LoadingState layout="inline" />;
  if (!query.data?.length) return null;
  return (
    <DetailSection title={t("registry.matchesFound")}>
      <p>{t("people.chooseExisting")}</p>
      <ul className="ui-plain-list">
        {query.data.map((row) => {
          const selected = model.selected?.person_id === row.person_id;
          return (
            <RecordRow
              key={row.person_id}
              title={[row.first_name, row.last_name].join(" ")}
              actions={
                !register || row.registry_student_id ? (
                  <NavigationButton size="default" onClick={() => open(row)}>
                    {t("registry.open")}
                  </NavigationButton>
                ) : (
                  canRegister &&
                  row.is_active && (
                    <Button
                      variant={selected ? "primary" : "secondary"}
                      aria-pressed={selected}
                      onClick={() => (selected ? model.reset() : model.choose(row.person_id))}
                    >
                      {t(selected ? "people.chosen" : "people.use")}
                    </Button>
                  )
                )
              }
            >
              <PersonCode code={row.record_code} />
              {!row.is_active && <p>{t("people.inactive")}</p>}
            </RecordRow>
          );
        })}
      </ul>
      <Checkbox
        checked={model.accepted}
        label={t("people.distinct")}
        onChange={(event) => (event.target.checked ? model.choose() : model.reset())}
      />
    </DetailSection>
  );
}
