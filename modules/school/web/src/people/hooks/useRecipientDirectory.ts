import type {
  RecipientChoice,
  RecipientDirectoryApiV1SchoolRecipientDirectoryGetData,
} from "@bod/api-client";

import {
  recipientDirectoryApiV1SchoolRecipientDirectoryGet,
  recipientPreviewApiV1SchoolRecipientDirectoryPreviewGet,
} from "@bod/api-client/sdk.gen";
import {
  zRecipientDirectoryApiV1SchoolRecipientDirectoryGetQuery as recipientDirectoryQuery,
  zRecipientPreviewApiV1SchoolRecipientDirectoryPreviewGetQuery as recipientPreviewQuery,
} from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  i18n,
  maxPageSize,
  recordQueries,
  today,
  useAuthStore,
  usePermissions,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

type RecipientQuery = NonNullable<RecipientDirectoryApiV1SchoolRecipientDirectoryGetData["query"]>;

type DirectoryPurpose = NonNullable<RecipientQuery["purpose"]>;

function checkedRecipients(rows: RecipientChoice[], purpose: DirectoryPurpose) {
  const identity = purpose === "communication" ? "account" : "person";
  if (rows.some((row) => row.purpose !== purpose || row.identity_type !== identity))
    throw new Error(i18n.t("school:student.unavailable"));
  return rows;
}

export const recipientDirectoryKey = (purpose: DirectoryPurpose, session: number) =>
  [...recordQueries.directory().queryKey, "recipients", purpose, session] as const;

export function useRecipientPreview(
  purpose: DirectoryPurpose,
  group?: { kind: "class" | "group"; id: string },
) {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  const filters = {
    purpose,
    on_date: today(),
    ...(group?.kind === "class" ? { class_id: group.id } : { group_id: group?.id }),
  };
  return useQuery({
    queryKey: [...recipientDirectoryKey(purpose, session), "preview", filters],
    enabled: !!group && can(purpose === "forms" ? "forms.write" : "communication.use"),
    staleTime: 30_000,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      const readPage = async (offset: number) => {
        const page = apiData(
          await recipientPreviewApiV1SchoolRecipientDirectoryPreviewGet({
            client: apiClient,
            signal,
            query: { ...filters, offset, limit: maxPageSize(recipientPreviewQuery) },
          }),
        );
        if (page.purpose !== purpose) throw new Error(i18n.t("school:student.unavailable"));
        checkedRecipients(page.items, purpose);
        return page;
      };
      const first = await readPage(0);
      const items = [...first.items];
      let next = first.next_offset;
      while (next !== null) {
        if (next !== items.length || next <= 0 || next >= first.addressable)
          throw new Error(i18n.t("school:student.unavailable"));
        signal.throwIfAborted();
        const page = await readPage(next);
        if (!page.items.length || page.addressable !== first.addressable)
          throw new Error(i18n.t("school:student.unavailable"));
        items.push(...page.items);
        next = page.next_offset;
      }
      if (
        items.length !== first.addressable ||
        new Set(items.map((row) => row.id)).size !== items.length
      )
        throw new Error(i18n.t("school:student.unavailable"));
      return { ...first, items, next_offset: null };
    },
  });
}

export function useRecipientDirectory(
  purpose: DirectoryPurpose,
  schoolRole?: NonNullable<RecipientQuery["school_role"]>,
) {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  const allowed =
    can(purpose === "forms" ? "forms.write" : "communication.use") &&
    (!schoolRole || can("school.manage"));
  const key = recipientDirectoryKey(purpose, session);
  return {
    ...useQuery({
      queryKey: schoolRole ? [...key, "role", schoolRole] : key,
      staleTime: 30_000,
      gcTime: 60_000,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) => {
            const rows = apiData(
              await recipientDirectoryApiV1SchoolRecipientDirectoryGet({
                client: apiClient,
                signal,
                query: { purpose, offset, limit, school_role: schoolRole },
              }),
            );
            return checkedRecipients(rows, purpose);
          },
          signal,
          { pageSize: maxPageSize(recipientDirectoryQuery) },
        ),
      enabled: allowed,
    }),
    allowed,
  };
}
