import { myChildrenApiV1ClassbookMyChildrenGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, useQueryValue, workspaceKey } from "@bod/core";
import { resolveChild, useChildren } from "@bod/school";
import { queryOptions } from "@tanstack/react-query";

export function useClassbookChildren() {
  return useChildren({
    permission: "classbook.read",
    query: queryOptions({
      queryKey: [...workspaceKey, "classbook-children"],
      queryFn: async ({ signal }) =>
        apiData(await myChildrenApiV1ClassbookMyChildrenGet({ client: apiClient, signal })),
    }),
  });
}

export function useClassbookStudent(all = false) {
  const { parent, children, available } = useClassbookChildren();
  const [requested, select] = useQueryValue("student");
  const child = parent && (requested || !all) ? resolveChild(available, requested) : undefined;
  return {
    parent,
    children,
    available,
    child,
    requested,
    setStudent: (id: string) => select(id, { request: "", absenceDay: "" }),
  };
}
