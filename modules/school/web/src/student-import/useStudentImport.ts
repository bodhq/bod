import type { Row } from "@bod/core";

import { rolesApiV1AdminRolesGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  createAccount,
  recordQueries,
  request,
  useAuthStore,
  useConfirm,
  usePermissions,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import {
  accountBody,
  type ImportPlan,
  type ImportSnapshot,
  type ImportYear,
  importColumnKeys,
  planStudentImport,
} from "./student-import";

type Progress = { completed: number; total: number };
export function useStudentImport(onClose: () => void) {
  const { t } = useTranslation("school");
  const { getResource } = useRecordCatalog();
  const scope = useRecordScope();
  const can = usePermissions();
  const client = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const [sessionVersion] = useState(() => useAuthStore.getState().sessionVersion);
  const [year] = useState<ImportYear>(() => ({
    id: String(scope?.defaults.school_year_id ?? ""),
    start: scope?.interval.start ?? "",
    end: scope?.interval.end ?? "",
    label: scope?.interval.label ?? "",
  }));
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [issued, setIssued] = useState<{ username: string; password: string }[]>([]);
  const [exportedCount, setExportedCount] = useState(0);
  const [progress, setProgress] = useState<Progress>({ completed: 0, total: 0 });
  const [saved, setSaved] = useState({ accounts: 0, classes: 0, enrollments: 0, links: 0 });
  const [finished, setFinished] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [started, setStarted] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const headers = ["cs", "en"].map((lng) => importColumnKeys.map((key) => t(key, { lng })));
  const uncertainAccounts = useRef(new Set<string>());
  const [recoveries, setRecoveries] = useState<string[]>([]);
  const current = () =>
    mounted.current && useAuthStore.getState().sessionVersion === sessionVersion;
  const checkSession = () => {
    if (!current()) throw new Error(t("import.sessionChanged"));
  };
  async function loadSnapshot(): Promise<ImportSnapshot> {
    checkSession();
    const collection = (id: string) =>
      client.fetchQuery({ ...recordQueries.all(getResource(id)), staleTime: 0 });
    const [users, classes, enrollments, links, years, roles] = await Promise.all([
      client.fetchQuery({ ...recordQueries.directory(), staleTime: 0 }),
      collection("classes"),
      collection("class_enrollments"),
      collection("parent_students"),
      collection("school_years"),
      can("roles.manage")
        ? client.fetchQuery({
            queryKey: ["access", "roles"],
            staleTime: 0,
            queryFn: async ({ signal }) =>
              apiData(await rolesApiV1AdminRolesGet({ client: apiClient, signal })),
          })
        : Promise.resolve(null),
    ]);
    checkSession();
    return { users, classes, enrollments, links, years, roles };
  }

  function updateRecoveries(snapshot: ImportSnapshot) {
    setRecoveries(
      snapshot.users
        .filter((user) => uncertainAccounts.current.has(user.username))
        .map((user) => user.username),
    );
  }
  const preview = useMutation({
    retry: false,
    mutationFn: async () => {
      const snapshot = await loadSnapshot();
      updateRecoveries(snapshot);
      setPlan(planStudentImport(text, snapshot, year, headers));
      setNeedsReview(false);
    },
  });
  const execute = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!plan || plan.issues.length || !can("users.manage") || !can("school.manage")) return;
      const snapshot = await loadSnapshot();
      const latest = planStudentImport(text, snapshot, year, headers);
      updateRecoveries(snapshot);
      if (latest.issues.length || latest.signature !== plan.signature) {
        setPlan(latest);
        throw new Error(t("import.changedReview"));
      }
      setStarted(true);
      setProgress({ completed: 0, total: latest.total });
      const users = new Map(snapshot.users.map((user) => [user.username, user]));
      const classes = new Map(
        [...latest.classrooms].flatMap(([key, classroom]) =>
          classroom.existing ? [[key, classroom.existing] as const] : [],
        ),
      );
      const advance = (kind: keyof typeof saved) => {
        setProgress((value) => ({ ...value, completed: value.completed + 1 }));
        setSaved((value) => ({ ...value, [kind]: value[kind] + 1 }));
      };
      async function create(resourceId: string, values: Row) {
        checkSession();
        const resource = getResource(resourceId);
        return request<Row>("POST", resource.path, { body: resource.parseCreate(values) });
      }
      try {
        for (const account of latest.newAccounts) {
          checkSession();
          // pri ztrate odpovedi muze ucet existovat bez prevzateho docasneho hesla
          uncertainAccounts.current.add(account.username);
          const created = await createAccount(accountBody(account));
          checkSession();
          uncertainAccounts.current.delete(account.username);
          users.set(account.username, created.user);
          setIssued((previous) => [
            ...previous,
            { username: created.user.username, password: created.temporary_password },
          ]);
          advance("accounts");
        }
        for (const classroom of latest.newClasses) {
          const created = await create("classes", {
            name: classroom.name,
            school_year_id: year.id,
          });
          checkSession();
          classes.set(classroom.key, created);
          advance("classes");
        }
        for (const enrollment of latest.enrollments) {
          await create("class_enrollments", {
            student_id: users.get(enrollment.student)?.id,
            class_id: classes.get(enrollment.classroom)?.id,
            valid_from: year.start,
            valid_to: year.end,
          });
          checkSession();
          advance("enrollments");
        }
        for (const link of latest.links) {
          await create("parent_students", {
            student_id: users.get(link.student)?.id,
            parent_id: users.get(link.parent)?.id,
          });
          checkSession();
          advance("links");
        }
        setFinished(true);
      } finally {
        if (current())
          await Promise.all([
            refresh(),
            client.invalidateQueries({ queryKey: ["access", "users"] }),
          ]);
      }
    },
    onError: () => {
      if (current()) setNeedsReview(true);
    },
  });
  const pending = preview.isPending || execute.isPending;
  const unexported = issued.length > exportedCount;
  const dirty = (!!text && !finished) || unexported;
  useUnsavedChanges(dirty || pending);
  function close() {
    if (pending) return;
    if (!dirty) {
      onClose();
      return;
    }
    confirm({
      title: t("import.closeTitle"),
      description: t(
        unexported
          ? "import.closeCredentials"
          : started
            ? "import.closePartial"
            : "import.closeDraft",
      ),
      confirmLabel: t("import.closeConfirm"),
      destructive: true,
      onConfirm: onClose,
    });
  }
  function review() {
    execute.reset();
    preview.mutate();
  }
  function edit() {
    setPlan(null);
    preview.reset();
    execute.reset();
  }
  return {
    dirty,
    year,
    text,
    setText,
    plan,
    issued,
    dismissCredentials: () => {
      setIssued([]);
      setExportedCount(0);
    },
    markExported: () => setExportedCount(issued.length),
    saved,
    finished,
    started,
    progress,
    needsReview,
    recoveries,
    pending,
    preview,
    execute,
    close,
    review,
    save: () => {
      if (saving.current) return;
      saving.current = true;
      execute.mutate(undefined, {
        onSettled: () => {
          saving.current = false;
        },
      });
    },
    edit,
  };
}
