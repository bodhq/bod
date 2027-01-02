import { useAuthStore, useConfirm, useTranslation } from "@bod/core";
import { type QueryClient, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";

type Draft = { assignment: string; week: string; value: string; original: string };
export type LoadDrafts = Record<string, Draft>;

const draftKey = "teaching-load-drafts";
const guarded = new WeakSet<QueryClient>();

// varovani musi prezit odchod z planu, dokud v karte zustava rozepsana dotace
function protectDrafts(client: QueryClient) {
  if (guarded.has(client)) return;
  guarded.add(client);
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", warn);
  const unsubscribe = client.getQueryCache().subscribe(({ query, type }) => {
    if (query.queryKey[0] !== draftKey || (type !== "updated" && type !== "removed")) return;
    const plans = client.getQueriesData<LoadDrafts>({ queryKey: [draftKey] });
    if (plans.some(([, drafts]) => drafts && Object.keys(drafts).length)) return;
    window.removeEventListener("beforeunload", warn);
    guarded.delete(client);
    unsubscribe();
  });
}

export function useTeachingLoadDrafts(plan: string) {
  const { t } = useTranslation("timetable");
  const confirm = useConfirm();
  const client = useQueryClient();
  const session = useAuthStore((state) => state.sessionVersion);
  // koncepty zustavaji v pameti karty i po navratu pres historii, pri zmene relace se cache vycisti
  const queryKey = [draftKey, session, plan];
  const { data: drafts = {} } = useQuery<LoadDrafts>({
    queryKey,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const count = Object.keys(drafts).length;
  function edit(assignment: string, week: string, value: string, stored: string) {
    const key = `${assignment}:${week}`;
    client.setQueryData<LoadDrafts>(queryKey, (prev = {}) => {
      const next = { ...prev };
      if (value === stored) delete next[key];
      else next[key] = { assignment, week, value, original: prev[key]?.original ?? stored };
      return next;
    });
    if (value !== stored) protectDrafts(client);
  }
  function clear(saved: LoadDrafts) {
    if (session !== useAuthStore.getState().sessionVersion) return;
    client.setQueryData<LoadDrafts>(queryKey, (prev = {}) => {
      const next = { ...prev };
      for (const [key, draft] of Object.entries(saved)) if (prev[key] === draft) delete next[key];
      return next;
    });
  }
  const discard = () =>
    confirm({
      title: t("loads.discard"),
      description: t("loads.discardHint"),
      confirmLabel: t("loads.discard"),
      destructive: true,
      onConfirm: () => clear(drafts),
    });
  return { drafts, count, edit, clear, discard };
}
