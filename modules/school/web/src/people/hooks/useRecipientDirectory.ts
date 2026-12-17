import type { RecipientDirectoryApiV1SchoolRecipientDirectoryGetData } from "@bod/api-client";

import {
  recipientDirectoryApiV1SchoolRecipientDirectoryGet,
  recipientPreviewApiV1SchoolRecipientDirectoryPreviewGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  recordQueries,
  today,
  useAuthStore,
  usePermissions,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

type RecipientQuery = NonNullable<RecipientDirectoryApiV1SchoolRecipientDirectoryGetData["query"]>;

type DirectoryPurpose = NonNullable<RecipientQuery["purpose"]>;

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
      const readPage = async (offset: number) =>
        apiData(
          await recipientPreviewApiV1SchoolRecipientDirectoryPreviewGet({
            client: apiClient,
            signal,
            query: { ...filters, offset, limit: 100 },
          }),
        );
      const first = await readPage(0);
      const items = [...first.items];
      let next = first.next_offset;
      while (next !== null && next === items.length && next < first.addressable) {
        signal.throwIfAborted();
        const page = await readPage(next);
        if (!page.items.length) break;
        items.push(...page.items);
        next = page.next_offset;
      }
      return { ...first, items };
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
          async (offset, limit) =>
            apiData(
              await recipientDirectoryApiV1SchoolRecipientDirectoryGet({
                client: apiClient,
                signal,
                query: { purpose, offset, limit, school_role: schoolRole },
              }),
            ),
          signal,
          { pageSize: 100 },
        ),
      enabled: allowed,
    }),
    allowed,
  };
}
