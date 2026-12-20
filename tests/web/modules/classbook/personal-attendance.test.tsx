import type { User } from "@core/auth/api";
import type { AttendanceView } from "@modules/classbook/attendance/attendance";
import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import {
  attendancePeriodError,
  attendanceSummary,
  initialAttendancePeriod,
} from "@modules/classbook/attendance/attendance";
import { getAttendanceView } from "@modules/classbook/attendance/attendance-api";
import { OwnAttendance } from "@modules/classbook/attendance/components/OwnAttendance";
import { OwnAttendanceOverview } from "@modules/classbook/attendance/components/OwnAttendanceOverview";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { getMyAttendance } from "../../../../modules/classbook/web/src/attendance/api";
import { resources, workflows } from "../../fixtures/catalog";
import { chooseOption, chooseRange, render } from "../../render";

vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/app/classbook",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@core/ui/feedback/toast", () => ({ toast: { success: vi.fn() } }));

vi.mock("@core/hooks/useQueryValue", async () => {
  const { useState } = await import("react");
  return { useQueryValue: (_key: string, fallback = "") => useState(fallback) };
});

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <RecordCatalogProvider catalog={{ resources, workflows }}>
        <ConfirmProvider>{children}</ConfirmProvider>
      </RecordCatalogProvider>
    </QueryClientProvider>
  );
}
function record(id: string, fields: Partial<AttendanceView> = {}): AttendanceView {
  return {
    id,
    student_id: "anna",
    classbook_entry_id: `internal-${id}`,
    status: "absent",
    subject_name: "Matematika",
    group_name: "1.A",
    starts_at: "2026-11-17T07:00:00Z",
    ends_at: "2026-11-17T07:45:00Z",
    absence_minutes: 45,
    excuse_state: "unresolved",
    can_request_excuse: true,
    is_excused: false,
    late_minutes: null,
    missed_minutes: 45,
    excuse_reason: null,
    note: "Interní poznámka učitele",
    recorded_by: "teacher",
    excused_by: null,
    excused_at: null,
    recorded_at: "2026-11-17T08:00:00Z",
    updated_at: "2026-11-17T08:00:00Z",
    ...fields,
  };
}
let rows: AttendanceView[];
let posts: unknown[];
let failure: number | null;
let attendanceCalls: URL[];
let unexpected: string[];
let ownPending: Set<string>;
beforeEach(() => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: {
      id: "guardian",
      active_role: "parent",
      permissions: ["profile.self.read", "classbook.read", "attendance.request", "timetable.read"],
    } as User,
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  rows = [record("absence")];
  posts = [];
  failure = null;
  attendanceCalls = [];
  unexpected = [];
  ownPending = new Set();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      if (url.pathname.endsWith("/my-children"))
        return Response.json([
          { student_id: "anna", name: "Anna Nováková" },
          { student_id: "adam", name: "Adam Bartoš" },
        ]);
      if (url.pathname.endsWith("/my-lessons"))
        return Response.json(
          rows
            .slice(
              Number(url.searchParams.get("offset")),
              Number(url.searchParams.get("offset")) + Number(url.searchParams.get("limit")),
            )
            .map((row) => ({
              id: row.classbook_entry_id,
              status: "signed",
              starts_at: row.starts_at,
              ends_at: row.ends_at,
              subject_id: `subject-${row.id}`,
              subject_name: row.subject_name,
              group_id: "class",
              group_name: row.group_name,
            })),
        );
      if (url.pathname.endsWith("/schedule"))
        return Response.json(
          rows.map((row) => ({
            subject_id: `subject-${row.id}`,
            subject_name: row.subject_name,
            group_id: "class",
            group_name: row.group_name,
          })),
        );
      if (url.pathname.endsWith("/my-excuse-requests"))
        return Response.json(
          ownPending.size ? [{ id: "own-request", student_id: "anna", status: "open" }] : [],
        );
      if (url.pathname.endsWith("/excuse-requests/own-request"))
        return Response.json({
          status: "open",
          items: rows
            .filter((row) => ownPending.has(row.id))
            .map((row) => ({
              attendance: { id: row.id },
              lesson_id: row.classbook_entry_id,
              subject_name: row.subject_name,
              item: { decision: "pending" },
            })),
        });
      if (url.pathname.endsWith("/attendance-summary")) {
        const filtered = rows.filter(
          (row) => row.student_id === url.searchParams.get("student_id"),
        );
        return Response.json({
          student_id: url.searchParams.get("student_id"),
          date_from: url.searchParams.get("date_from"),
          date_to: url.searchParams.get("date_to"),
          checked_lessons: filtered.length,
          recorded_attendance_count: filtered.length,
          missing_attendance_count: 0,
          recorded_scope_complete: true,
          groups: filtered.map((row) => ({
            subject_id: `subject-${row.id}`,
            subject_name: row.subject_name ?? null,
            lesson_count: 1,
            scheduled_minutes: 45,
            recorded_minutes: 45,
            absent_minutes: row.absence_minutes ?? 0,
            excused_minutes: 0,
            unexcused_minutes: 0,
            unresolved_minutes: row.absence_minutes ?? 0,
            missing_attendance_count: 0,
          })),
          total_groups: filtered.length,
          offset: 0,
          limit: 20,
        });
      }
      if (url.pathname.endsWith("/my-attendance")) {
        attendanceCalls.push(url);
        const student = url.searchParams.get("student_id");
        const filtered = rows.filter((row) => row.student_id === student);
        const offset = Number(url.searchParams.get("offset"));
        return Response.json(
          filtered.slice(offset, offset + Number(url.searchParams.get("limit"))).map((row) => ({
            id: row.id,
            student_id: row.student_id,
            classbook_entry_id: row.classbook_entry_id,
            status: row.status,
            is_excused: row.is_excused,
            late_minutes: row.late_minutes,
            missed_minutes: row.absence_minutes,
            note: null,
            excuse_reason: row.excuse_reason,
          })),
        );
      }
      if (input.method === "POST" && url.pathname.endsWith("/excuse-requests")) {
        const body = await input.json();
        posts.push(body);
        if (failure) {
          if (failure === 409) {
            ownPending = new Set(body.attendance_record_ids);
            rows = rows.map((row) => ({
              ...row,
              excuse_state: "pending",
              can_request_excuse: false,
            }));
          }
          return Response.json(
            {
              error: {
                code: failure === 409 ? "RESOURCE_CONFLICT" : "DATABASE_UNAVAILABLE",
                message: "Žádost nelze nyní odeslat.",
              },
            },
            { status: failure },
          );
        }
        ownPending = new Set(body.attendance_record_ids);
        rows = rows.map((row) =>
          body.attendance_record_ids.includes(row.id)
            ? { ...row, excuse_state: "pending", can_request_excuse: false }
            : row,
        );
        return Response.json({ id: "request" });
      }
      unexpected.push(url.pathname);
      return Response.json([]);
    }),
  );
});
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: "" });
  vi.unstubAllGlobals();
});

async function openRequest() {
  await screen.findByRole("checkbox", { name: /^Vybrat Matematika/ });
  const form = screen.getByRole("form", { name: "Nová omluvenka" });
  fireEvent.change(within(form).getByLabelText("Důvod omluvení"), {
    target: { value: "Návštěva lékaře" },
  });
  return form;
}

it("combines the original endpoints and does not invent another guardian's pending state", async () => {
  rows = [record("pending", { excuse_state: "pending", can_request_excuse: false })];
  render(<OwnAttendance />, { wrapper });
  const lessons = within(await screen.findByRole("region", { name: "17. 11. 2026" }));
  expect(lessons.getByText("Matematika")).toBeVisible();
  expect(lessons.getByText("17. 11. 2026", { selector: "time" })).toBeVisible();
  expect(lessons.getByText("08:00–08:45")).toBeVisible();
  expect(screen.queryByText("1.A")).toBeNull();
  expect(lessons.getByText("Nepřítomen")).toBeVisible();
  expect(screen.getByRole("checkbox", { name: /^Vybrat/ })).toBeEnabled();
  expect(lessons.getByText("45 min")).toBeVisible();
  expect(
    await getAttendanceView("anna", { from: "2026-11-17", to: "2026-11-18" }, { requests: true }),
  ).toMatchObject([{ excuse_state: "unresolved", can_request_excuse: true }]);
  expect(screen.queryByText("Vaše žádost čeká")).toBeNull();
  expect(screen.queryByText(/neomluven|internal-|Interní poznámka/)).toBeNull();
  expect(unexpected).toEqual([]);
});

it("sends the selected records together and refreshes their state", async () => {
  rows.push(
    record("second", {
      subject_name: "Čeština",
      starts_at: "2026-11-17T08:00:00Z",
      ends_at: "2026-11-17T08:45:00Z",
    }),
  );
  render(<OwnAttendance />, { wrapper });
  await screen.findByText("Počet hodin: 2");
  fireEvent.change(screen.getByLabelText("Důvod omluvení"), { target: { value: "Nemoc" } });
  fireEvent.click(screen.getByRole("button", { name: "Odeslat omluvenku" }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts).toEqual([
    {
      command_id: expect.any(String),
      student_id: "anna",
      reason: "Nemoc",
      attendance_record_ids: ["absence", "second"],
    },
  ]);
  await waitFor(() => expect(screen.getByLabelText("Důvod omluvení")).toHaveValue(""));
  await waitFor(() => expect(screen.queryByRole("checkbox", { name: /^Vybrat/ })).toBeNull());
});

it("preserves the submission and command identity when retrying an uncertain result", async () => {
  failure = 503;
  render(<OwnAttendance />, { wrapper });
  const form = await openRequest();
  fireEvent.click(within(form).getByRole("button", { name: "Odeslat omluvenku" }));
  await screen.findByText("Omluvenku se nepodařilo odeslat");
  expect(screen.getByLabelText("Důvod omluvení")).toHaveValue("Návštěva lékaře");
  expect(screen.getByRole("checkbox", { name: /^Vybrat/ })).toBeChecked();
  expect(screen.getByLabelText("Období absence")).toBeDisabled();
  expect(screen.getByLabelText("Důvod omluvení")).toHaveValue("Návštěva lékaře");
  failure = null;
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Ověřit výsledek" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Ověřit výsledek" }));
  await waitFor(() => expect(posts).toHaveLength(2));
  expect(posts[1]).toEqual(posts[0]);
});

it("refreshes a concurrent request conflict and blocks retry without silently changing the submission", async () => {
  failure = 409;
  render(<OwnAttendance />, { wrapper });
  const form = await openRequest();
  fireEvent.click(within(form).getByRole("button", { name: "Odeslat omluvenku" }));
  await waitFor(() =>
    expect(within(form).getByRole("button", { name: "Odeslat omluvenku" })).toBeDisabled(),
  );
  await screen.findByText("Stav hodin se změnil");
  expect(within(form).getByLabelText("Důvod omluvení")).toHaveValue("Návštěva lékaře");
  expect(posts).toHaveLength(1);
  const box = screen.getByRole("checkbox", { name: /^Vybrat/ });
  expect(box).toBeChecked();
  expect(box).not.toBeDisabled();
  fireEvent.click(box);
  expect(screen.queryByRole("checkbox", { name: /^Vybrat/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Odeslat omluvenku" })).toBeNull();
  expect(posts).toHaveLength(1);
});

it("confirms discarding a draft before switching children and never carries the selection across", async () => {
  rows.push(record("adam-absence", { student_id: "adam", subject_name: "Fyzika" }));
  render(<OwnAttendance />, { wrapper });
  await openRequest();
  await chooseOption(screen.getByRole("combobox", { name: "Dítě" }), "Adam Bartoš");
  expect(screen.getByRole("combobox", { name: "Dítě" })).toHaveTextContent("Anna Nováková");
  const confirmation = screen.getByRole("dialog", { name: "Zahodit rozepsanou omluvenku?" });
  fireEvent.click(within(confirmation).getByRole("button", { name: "Zahodit změny" }));
  const lessons = within(await screen.findByRole("region", { name: "17. 11. 2026" }));
  expect(lessons.getByText("Fyzika")).toBeVisible();
  expect(screen.getByRole("checkbox", { name: /^Vybrat Fyzika/ })).toBeChecked();
  expect(screen.getByLabelText("Důvod omluvení")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Odeslat omluvenku" })).toBeDisabled();
});

it("uses inclusive dates and keeps unconfirmed calendar changes out of requests", async () => {
  render(<OwnAttendance />, { wrapper });
  await screen.findByText("Počet hodin: 1");
  await chooseRange(screen.getByLabelText("Období absence"), "2026-11-17", "2026-11-17");
  await waitFor(() =>
    expect(attendanceCalls.at(-1)?.searchParams.get("date_to")).toBe("2026-11-18"),
  );
  expect(attendanceCalls.at(-1)?.searchParams.get("date_from")).toBe("2026-11-17");
  const count = attendanceCalls.length;
  fireEvent.click(screen.getByLabelText("Období absence"));
  expect(attendanceCalls).toHaveLength(count);
  fireEvent.click(screen.getByRole("button", { name: "Zavřít kalendář", exact: true }));
  expect(attendanceCalls).toHaveLength(count);
});

it("keeps period filters on every page", async () => {
  rows = Array.from({ length: 53 }, (_, i) => record(`record-${i}`));
  const result = await getMyAttendance("anna", undefined, { from: "2026-11-01", to: "2026-12-01" });
  expect(result).toHaveLength(53);
  expect(attendanceCalls.map((url) => url.searchParams.get("offset"))).toEqual(["0", "50"]);
  expect(
    attendanceCalls.every(
      (url) =>
        url.searchParams.get("date_from") === "2026-11-01" &&
        url.searchParams.get("date_to") === "2026-12-01",
    ),
  ).toBe(true);
});

it("limits a batch explicitly and shows unknown duration without inventing minutes", async () => {
  rows = Array.from({ length: 101 }, (_, i) => record(`record-${i}`, { absence_minutes: null }));
  render(<OwnAttendance />, { wrapper });
  await screen.findByText("V omluvence může být nejvýše 100 hodin");
  await screen.findAllByRole("checkbox", { name: /^Vybrat Matematika/ });
  expect(
    screen
      .getAllByRole("checkbox", { name: /^Vybrat/ })
      .filter((box) => (box as HTMLInputElement).checked),
  ).toHaveLength(101);
  expect(screen.queryByText(/Součet minut je nezahrnuje/)).toBeNull();
  expect(screen.getAllByText(/délka neuvedena/)).toHaveLength(101);
}, 15_000); // plna sada 101 radku bezi v CI i pod coverage

it("shows a read-only guardian the context without offering submission", async () => {
  useAuthStore.setState({
    user: {
      id: "guardian",
      active_role: "parent",
      permissions: ["profile.self.read", "classbook.read", "timetable.read"],
    } as User,
  });
  rows = [record("absence", { can_request_excuse: false })];
  render(<OwnAttendanceOverview />, { wrapper });
  expect(await screen.findByText("Matematika")).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: /^Vybrat/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Omluvit|Vybrat vše/ })).toBeNull();
});

it("counts actual minutes and rejects malformed periods", () => {
  expect(
    attendanceSummary([
      record("late", { absence_minutes: 7 }),
      record("early", { absence_minutes: 12 }),
      record("unknown", { absence_minutes: null }),
    ]),
  ).toEqual({ records: 3, minutes: 19, unknownMinutes: 1, pending: 0 });
  expect(attendancePeriodError("2026-02-30", "2026-03-01")).toBeTruthy();
  expect(attendancePeriodError("", "2026-03-01")).toBeTruthy();
  expect(attendancePeriodError("2026-03-01", "2026-03-01")).toBeNull();
  expect(initialAttendancePeriod().from).toMatch(/^\d{4}-\d{2}-01$/);
});

it("does not offer an already submitted absence in a new excuse draft", async () => {
  ownPending.add("absence");
  render(<OwnAttendance />, { wrapper });
  expect(await screen.findByText("V tomto období není absence k omluvení")).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: /^Vybrat/ })).toBeNull();
});

it("does not require timetable permissions or invent unavailable subject names", async () => {
  rows = [record("absence", { subject_name: undefined })];
  useAuthStore.setState({
    user: {
      id: "guardian",
      active_role: "parent",
      permissions: ["profile.self.read", "classbook.read"],
    } as User,
  });
  render(<OwnAttendanceOverview />, { wrapper });
  expect(await screen.findByText("Předmět neuveden")).toBeVisible();
  expect(screen.getByRole("table")).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: /^Vybrat/ })).toBeNull();
});
