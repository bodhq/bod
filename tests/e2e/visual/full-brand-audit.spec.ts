import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

import {
  type CrawlRoleConfig,
  crawlAndAuditRole,
  writeAuditReportArtifact,
} from "../support/audit/crawler";
import { runBrandAudit } from "../support/audit/runner";
import { openControls } from "../support/controls";
import { example } from "../support/visual-example";
import { fixtures } from "../support/visual-inventory";

const reportDir = process.env.BOD_AUDIT_REPORT_DIR;
const reportOnly = Boolean(reportDir);

const publicConfig: CrawlRoleConfig = {
  role: "public",
  seedRoutes: ["/login", "/activate", "/password-reset", "/neexistujici-cesta"],
  deepSweepRoutes: ["/login"],
};

const adminShards: { id: string; title: string; config: CrawlRoleConfig }[] = [
  {
    id: "admin-core",
    title: "core, přehled, oznámení a nastavení",
    config: {
      role: "admin",
      discoverPrefix: "/app/settings/",
      maxRoutes: 40,
      exploreTabs: true,
      seedRoutes: [
        "/app",
        "/app/notifications",
        "/app/notifications?tab=work",
        "/app/notifications?tab=preferences",
        "/app/settings/profile",
        "/app/settings/profile?section=preferences",
        "/app/settings/appearance",
        "/app/settings/security",
        "/app/settings/security/mfa",
        "/app/settings/access",
        "/app/settings/access?section=roles",
        "/app/settings/system",
        "/app/settings/system?systemSection=policies",
        "/app/settings/system?systemSection=modules",
        "/app/settings/system?systemSection=modules&library=community",
        "/app/neexistujici-stranka",
      ],
      deepSweepRoutes: [
        "/app",
        "/app/settings/appearance",
        "/app/settings/system?systemSection=modules",
      ],
    },
  },
  {
    id: "admin-timetable",
    title: "rozvrh (všechny pohledy, změny + všechny 3 fáze a kroky plánovače)",
    config: {
      role: "admin",
      discoverPrefix: "/app/timetable",
      maxRoutes: 40,
      exploreTabs: true,
      seedRoutes: [
        "/app/timetable",
        "/app/timetable?view=changes",
        "/app/timetable?view=manage",
        "/app/timetable?view=manage&step=plans",
        "/app/timetable?view=manage&step=prepare",
        "/app/timetable?view=manage&step=cycle",
        "/app/timetable?view=manage&step=setup",
        "/app/timetable?view=manage&step=groups",
        "/app/timetable?view=manage&step=teaching",
        "/app/timetable?view=manage&step=calendar",
        "/app/timetable?view=manage&step=blocks",
        "/app/timetable?view=manage&step=preferences",
        "/app/timetable?view=manage&step=versions",
        "/app/timetable?view=manage&step=review",
      ],
      deepSweepRoutes: ["/app/timetable", "/app/timetable?view=manage&step=prepare"],
    },
  },
  {
    id: "admin-school-rooms",
    title: "škola a učebny (všechny evidence, lidé, správa, přesuny)",
    config: {
      role: "admin",
      discoverPrefix: "/app/school",
      maxRoutes: 45,
      exploreTabs: true,
      seedRoutes: [
        "/app/school",
        "/app/school?schoolArea=people&adminSection=people",
        "/app/school?schoolArea=administration&adminSection=documents",
        "/app/rooms",
        "/app/rooms?evidence=rooms",
        "/app/rooms?evidence=buildings",
        "/app/rooms?evidence=room_distance_models",
        "/app/rooms?evidence=room_distance_models&transferView=overview",
        "/app/rooms?evidence=room_distance_models&transferView=times",
        "/app/rooms?evidence=room_distance_models&transferView=relative",
      ],
      deepSweepRoutes: ["/app/school"],
    },
  },
  {
    id: "admin-teaching",
    title: "třídnice, hodnocení a úkoly (všechny subkategorie)",
    config: {
      role: "admin",
      discoverPrefix: "/app/classbook",
      maxRoutes: 35,
      exploreTabs: true,
      seedRoutes: [
        "/app/classbook",
        "/app/grading",
        "/app/grading?area=book",
        "/app/grading?area=assessments",
        "/app/grading?area=classification",
        "/app/grading?area=policies",
        "/app/assignments",
        "/app/assignments?assignmentArea=assignments",
        "/app/assignments?assignmentArea=quizzes",
        "/app/assignments?assignmentArea=live",
      ],
      deepSweepRoutes: ["/app/classbook"],
    },
  },
  {
    id: "admin-collab",
    title: "komunikace, kalendář, formuláře a rezervace (všechny subkategorie)",
    config: {
      role: "admin",
      discoverPrefix: "/app/communication",
      maxRoutes: 30,
      exploreTabs: true,
      seedRoutes: [
        "/app/communication",
        "/app/communication?pane=chats",
        "/app/communication?pane=teams",
        "/app/communication?pane=saved",
        "/app/calendar",
        "/app/forms",
        "/app/reservations",
        "/app/reservations?bookingView=resources",
        "/app/reservations?bookingView=mine",
        "/app/reservations?bookingView=series",
      ],
      deepSweepRoutes: ["/app/communication"],
    },
  },
];

const teacherConfig: CrawlRoleConfig = {
  role: "teacher",
  discoverPrefix: "/app/",
  maxRoutes: 80,
  exploreTabs: true,
  seedRoutes: [
    "/app",
    "/app/notifications",
    "/app/timetable",
    "/app/classbook",
    "/app/grading",
    "/app/assignments",
  ],
  deepSweepRoutes: ["/app", "/app/classbook", "/app/grading"],
};

const studentConfig: CrawlRoleConfig = {
  role: "student",
  discoverPrefix: "/app/",
  maxRoutes: 35,
  exploreTabs: true,
  seedRoutes: ["/app", "/app/timetable", "/app/school", "/app/assignments", "/app/grading"],
  deepSweepRoutes: ["/app", "/app/timetable"],
};

const parentConfig: CrawlRoleConfig = {
  role: "parent",
  discoverPrefix: "/app/",
  maxRoutes: 35,
  exploreTabs: true,
  seedRoutes: ["/app", "/app/timetable", "/app/school", "/app/classbook", "/app/grading"],
  deepSweepRoutes: ["/app"],
};

test.describe("Full Brand Audit · veřejné obrazovky", () => {
  test("veřejné cesty (10 pravidel × light/dark × desktop/mobile)", async ({ page }) => {
    test.setTimeout(180000);
    const summary = await crawlAndAuditRole(page, publicConfig, { reportOnly });
    if (reportDir) writeAuditReportArtifact(resolve(reportDir, "public.json"), summary);
    expect(summary.visitedRoutes.length).toBeGreaterThanOrEqual(4);
  });
});

test.describe("Full Brand Audit · role admin (všech 10 modulů + subkategorie + sub-subkategorie)", () => {
  test.use({ storageState: process.env.BOD_DEMO_STORAGE_STATE });

  for (const shard of adminShards) {
    test(`admin · ${shard.title}`, async ({ page }) => {
      test.skip(
        !process.env.BOD_DEMO_STORAGE_STATE,
        "Vyžaduje demo relaci v BOD_DEMO_STORAGE_STATE",
      );
      test.setTimeout(480000);
      const summary = await crawlAndAuditRole(page, shard.config, { reportOnly });
      if (reportDir) writeAuditReportArtifact(resolve(reportDir, `${shard.id}.json`), summary);
      expect(summary.visitedRoutes.length).toBeGreaterThanOrEqual(3);
    });
  }
});

test.describe("Full Brand Audit · role učitel", () => {
  test.use({ storageState: process.env.BOD_TEACHER_STORAGE_STATE });

  test("kompletní průchod učitel", async ({ page }) => {
    test.skip(
      !process.env.BOD_TEACHER_STORAGE_STATE,
      "Vyžaduje demo relaci v BOD_TEACHER_STORAGE_STATE",
    );
    test.setTimeout(600000);
    const summary = await crawlAndAuditRole(page, teacherConfig, { reportOnly });
    if (reportDir) writeAuditReportArtifact(resolve(reportDir, "teacher.json"), summary);
    expect(summary.visitedRoutes.length).toBeGreaterThan(4);
  });
});

test.describe("Full Brand Audit · role žák", () => {
  test.use({ storageState: process.env.BOD_STUDENT_STORAGE_STATE });

  test("kompletní průchod žák", async ({ page }) => {
    test.skip(
      !process.env.BOD_STUDENT_STORAGE_STATE,
      "Vyžaduje demo relaci v BOD_STUDENT_STORAGE_STATE",
    );
    test.setTimeout(480000);
    const summary = await crawlAndAuditRole(page, studentConfig, { reportOnly });
    if (reportDir) writeAuditReportArtifact(resolve(reportDir, "student.json"), summary);
    expect(summary.visitedRoutes.length).toBeGreaterThan(3);
  });
});

test.describe("Full Brand Audit · role rodič", () => {
  test.use({ storageState: process.env.BOD_PARENT_STORAGE_STATE });

  test("kompletní průchod rodič", async ({ page }) => {
    test.skip(
      !process.env.BOD_PARENT_STORAGE_STATE,
      "Vyžaduje demo relaci v BOD_PARENT_STORAGE_STATE",
    );
    test.setTimeout(480000);
    const summary = await crawlAndAuditRole(page, parentConfig, { reportOnly });
    if (reportDir) writeAuditReportArtifact(resolve(reportDir, "parent.json"), summary);
    expect(summary.visitedRoutes.length).toBeGreaterThan(3);
  });
});

test.describe("Full Brand Audit · izolované komponenty a fixtures", () => {
  test("galerie /__controls (10 pravidel × light/dark × corners)", async ({ page }) => {
    test.setTimeout(180000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openControls(page);
    await page.locator(".specimen-content").waitFor({ timeout: 15000 });
    const reports = [];
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"] as const) {
        reports.push(
          await runBrandAudit(page, `/__controls [${width}/${theme}]`, {
            role: "controls",
            preferences: { theme, corners: "soft", density: "standard", reduceMotion: true },
            requireSingleH1: false,
            sweepPreferences: width === 1440 && theme === "light",
          }),
        );
      }
    }
    if (reportDir) {
      writeAuditReportArtifact(resolve(reportDir, "controls.json"), {
        role: "public",
        visitedRoutes: ["/__controls"],
        discoveredTabs: 0,
        discoveredOverlays: 0,
        coveredModules: [],
        missingModules: [],
        totalScreensAudited: reports.length,
        totalChecks: reports.reduce((s, r) => s + r.totalChecks, 0),
        totalElements: reports.reduce((s, r) => s + r.totalElements, 0),
        totalFindings: reports.reduce((s, r) => s + r.totalFindings, 0),
        reports,
      });
    }
    if (!reportOnly) {
      for (const r of reports) {
        const formatted = r.results.flatMap((res) =>
          res.findings.map((f) => `[${res.rule}:${f.code}] ${f.selector} — ${f.message}`),
        );
        expect.soft(formatted, r.screen).toEqual([]);
      }
    }
  });

  const skeletonFixtures = new Set([
    "apps/web/tests/VisualWorkspace.tsx",
    "modules/timetable/web/tests/LessonChangesExample.tsx",
    "modules/timetable/web/tests/VisualExamples.tsx",
  ]);
  const allFixtures = fixtures(resolve(__dirname, "../../.."));
  test(`všech ${allFixtures.length} izolovaných fixtures`, async ({ page }) => {
    test.setTimeout(300000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reports = [];
    for (const source of allFixtures) {
      await example(page, source);
      await page
        .locator(
          "html[data-example-loaded] body :is(button,input,article,section,h1,h2,h3):visible",
        )
        .first()
        .waitFor({ timeout: 15000 });
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        reports.push(
          await runBrandAudit(page, `${source} [${width}/light]`, {
            role: "fixture",
            preferences: {
              theme: "light",
              corners: "soft",
              density: "standard",
              reduceMotion: true,
            },
            requireSingleH1: false,
            checkFocusTraversal: false,
            allowSkeletons: skeletonFixtures.has(source),
          }),
        );
      }
    }
    if (reportDir) {
      writeAuditReportArtifact(resolve(reportDir, "fixtures.json"), {
        role: "public",
        visitedRoutes: allFixtures,
        discoveredTabs: 0,
        discoveredOverlays: 0,
        coveredModules: [],
        missingModules: [],
        totalScreensAudited: reports.length,
        totalChecks: reports.reduce((s, r) => s + r.totalChecks, 0),
        totalElements: reports.reduce((s, r) => s + r.totalElements, 0),
        totalFindings: reports.reduce((s, r) => s + r.totalFindings, 0),
        reports,
      });
    }
    if (!reportOnly) {
      for (const r of reports) {
        const formatted = r.results.flatMap((res) =>
          res.findings.map((f) => `[${res.rule}:${f.code}] ${f.selector} — ${f.message}`),
        );
        expect.soft(formatted, r.screen).toEqual([]);
      }
    }
  });
});
