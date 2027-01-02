import { expect, test } from "@playwright/test";

import {
  auditAccessibility,
  auditBrandTokens,
  auditConcentricity,
  auditFocusKeyboard,
  auditHierarchy,
  auditI18nReadability,
  auditLayoutHygiene,
  auditMotionStability,
  auditSpacing,
  auditStatesPrefs,
} from "../support/audit";

test.describe("Brand Audit Engine · self-tests všech 10 pravidel", () => {
  test("1. spacing detekuje chybný field-gap a stack vzdálenost", async ({ page }) => {
    await page.setContent(`
      <style>
        :root { --field-gap: 6px; --section-gap: 12px; --bod-space-1-5: 6px; --bod-space-3: 12px; }
        .ui-stack { display: flex; flex-direction: column; gap: 12px; }
        .ui-field { display: grid; gap: var(--field-gap); }
      </style>
      <div class="ui-stack">
        <div class="ui-field"><label for="a">Jméno</label><div class="ui-field-body"><input id="a" /></div></div>
        <div class="ui-field"><label for="b">E-mail</label><div class="ui-field-body"><input id="b" /></div></div>
      </div>
    `);
    expect((await auditSpacing(page)).findings).toEqual([]);

    await page.addStyleTag({ content: "#b { margin-top: 5px; }" });
    const bad = await auditSpacing(page);
    expect(bad.findings.map((f) => f.code)).toContain("field-gap");
  });

  test("2. concentricity ověří soustředné rohy a odhalí porušený poloměr", async ({ page }) => {
    await page.setContent(`
      <style>
        .ui-select-popup {
          width: 240px;
          padding: 12px;
          border: 1px solid #ccc;
          background: #fff;
          border-radius: 25px;
        }
        .ui-select-option {
          display: block;
          width: 100%;
          height: 44px;
          background: #eee;
          border: 0;
          border-radius: 12px;
        }
      </style>
      <div class="ui-select-popup">
        <button class="ui-select-option">První volba</button>
      </div>
    `);
    const ok = await auditConcentricity(page);
    expect(ok.checked).toBeGreaterThan(0);
    expect(ok.findings).toEqual([]);

    // Porušíme soustřednost: vnější 16px místo 25px (12 + 12 + 1)
    await page.addStyleTag({ content: ".ui-select-popup { border-radius: 16px; }" });
    const bad = await auditConcentricity(page);
    expect(bad.findings.some((f) => f.code.startsWith("non-concentric-"))).toBe(true);
  });

  test("3. hierarchy odhalí chybějící h1, přeskočený nadpis a dvě primární akce", async ({
    page,
  }) => {
    await page.setContent(`
      <main>
        <h1 style="font-size: 32px">Rozvrh</h1>
        <h2 style="font-size: 20px">Pondělí</h2>
        <div class="ui-form-actions" style="display:flex; gap:8px">
          <button class="ui-button" data-variant="secondary" style="height:44px">Zrušit</button>
          <button class="ui-button" data-variant="primary" style="height:44px">Uložit</button>
        </div>
      </main>
    `);
    expect((await auditHierarchy(page, { requireSingleH1: true })).findings).toEqual([]);

    await page.setContent(`
      <main>
        <h2 style="font-size: 20px">Bez h1</h2>
        <h4 style="font-size: 24px">Přeskočený nadpis</h4>
        <div class="ui-form-actions" style="display:flex; gap:8px">
          <button class="ui-button" data-variant="primary" style="height:44px">Akce 1</button>
          <button class="ui-button" data-variant="primary" style="height:36px">Akce 2</button>
        </div>
      </main>
    `);
    const bad = await auditHierarchy(page, { requireSingleH1: true });
    const codes = bad.findings.map((f) => f.code);
    expect(codes).toContain("missing-h1");
    expect(codes).toContain("skipped-heading-level");
    expect(codes).toContain("multiple-primary-actions");
    expect(codes).toContain("mismatched-row-control-height");
  });

  test("4. brand-tokens odhalí cizí písmo, barvu a zdvojený obrys povrchu", async ({ page }) => {
    await page.setContent(`
      <style>
        :root { --bod-type-body: 16px; --bod-type-regular: 400; --text: #191d21; }
        body { font-family: sans-serif; font-size: 16px; font-weight: 400; color: var(--text); }
        .ui-panel { border: 1px solid #d6dcdf; padding: 16px; }
      </style>
      <section class="ui-panel"><p>Čitelný text</p></section>
    `);
    expect((await auditBrandTokens(page)).findings).toEqual([]);

    await page.addStyleTag({
      content: `
        .ui-panel { box-shadow: inset 0 0 0 1px #d6dcdf; }
        .ui-panel p { color: #ff00aa; font-family: serif; font-size: 19px; }
      `,
    });
    const codes = (await auditBrandTokens(page)).findings.map((f) => f.code);
    expect(codes).toContain("double-surface-outline");
    expect(codes).toContain("off-brand-text-color");
    expect(codes).toContain("off-brand-font-family");
    expect(codes).toContain("off-scale-font-size");
  });

  test("5. layout-hygiene odhalí mrtvou díru, malý dotykový cíl, ořez a kolizi", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.setContent(`
      <main>
        <button class="ui-button" style="height:44px; min-width:88px">Uložit</button>
        <div class="ui-form-feedback" style="height:0"></div>
      </main>
    `);
    expect((await auditLayoutHygiene(page)).findings).toEqual([]);

    await page.setContent(`
      <main>
        <div class="ui-form-feedback" style="height:60px"></div>
        <div style="display:flex">
          <button style="width:18px; height:18px">X</button>
          <button style="width:44px; height:44px; margin-left:-10px">Překryv</button>
        </div>
        <h1 style="width:40px; overflow:hidden; white-space:nowrap">Velmi dlouhý oříznutý titulek</h1>
      </main>
    `);
    const codes = (await auditLayoutHygiene(page)).findings.map((f) => f.code);
    expect(codes).toContain("empty-dead-space");
    expect(codes).toContain("touch-target-wcag");
    expect(codes).toContain("sibling-overlap");
    expect(codes).toContain("clipped-element-text");
  });

  test("6. accessibility (axe-core WCAG 2.2 AA) zachytí tlačítko bez názvu", async ({ page }) => {
    await page.setContent(
      `<html lang="cs"><head><title>Test</title></head><body><main><h1>Nadpis</h1><button>Akce</button></main></body></html>`,
    );
    expect((await auditAccessibility(page)).findings).toEqual([]);

    await page.setContent(
      `<html lang="cs"><head><title>Test</title></head><body><main><h1>Nadpis</h1><button></button></main></body></html>`,
    );
    const bad = await auditAccessibility(page);
    expect(bad.findings.some((f) => f.code === "button-name")).toBe(true);
  });

  test("7. focus-keyboard odhalí kladný tabindex, chybějící focus ring a zakrytí (WCAG 2.4.11)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 600, height: 400 });
    await page.setContent(`
      <style>
        button:focus-visible { outline: 2px solid #496600; outline-offset: 2px; }
      </style>
      <main><button>Viditelné tlačítko</button></main>
    `);
    expect((await auditFocusKeyboard(page, { maxSteps: 3 })).findings).toEqual([]);

    await page.setContent(`
      <style>
        .cover { position: fixed; inset: 0; height: 120px; background: rgba(0,0,0,0.9); z-index: 10; }
        button { outline: none !important; box-shadow: none !important; }
      </style>
      <div class="cover">Sticky lišta</div>
      <main style="margin-top:20px"><button tabindex="3">Zakryté tlačítko</button></main>
    `);
    const codes = (await auditFocusKeyboard(page, { maxSteps: 3 })).findings.map((f) => f.code);
    expect(codes).toContain("positive-tabindex");
    expect(codes).toContain("missing-focus-indicator");
    expect(codes).toContain("focus-obscured");

    // Kalibrace: stretched-link (.ui-record-target::after) i tlačítko s ::after fokusem musí projít bez falešného poplachu
    await page.setContent(`
      <style>
        .ui-record-row { position: relative; height: 56px; list-style: none; }
        .ui-record-target { outline: none; border: 0; background: none; height: 22px; }
        .ui-record-target::after { content: ""; position: absolute; inset: 0; }
        .ui-record-target:focus-visible::after { outline: 2px solid #496600; }
      </style>
      <ul><li class="ui-record-row"><button class="ui-record-target">Záznam</button></li></ul>
    `);
    expect((await auditFocusKeyboard(page, { maxSteps: 2 })).findings).toEqual([]);
    expect((await auditLayoutHygiene(page)).findings).toEqual([]);
  });

  test("8. motion-stability hlídá nulové přechody při reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setContent(`<button style="transition: opacity 0s">Klid</button>`);
    expect((await auditMotionStability(page)).findings).toEqual([]);

    await page.setContent(`<button style="transition: opacity 250ms ease">Animace</button>`);
    const codes = (await auditMotionStability(page)).findings.map((f) => f.code);
    expect(codes).toContain("reduced-motion-transition");
  });

  test("9. i18n-readability chytí nepřeložený klíč, undefined a zakázané capitalize", async ({
    page,
  }) => {
    await page.setContent(`<main><p>Větná kapitalizace funguje.</p></main>`);
    expect((await auditI18nReadability(page)).findings).toEqual([]);

    await page.setContent(`
      <main>
        <p>school:people.missingTitle</p>
        <p>Hodnota je undefined</p>
        <span style="text-transform: capitalize">špatně velká písmena</span>
      </main>
    `);
    const codes = (await auditI18nReadability(page)).findings.map((f) => f.code);
    expect(codes).toContain("untranslated-i18n-key");
    expect(codes).toContain("raw-undefined-or-nan");
    expect(codes).toContain("forbidden-css-capitalize");
  });

  test("10. states-prefs odhalí zaseklý skeleton a barevný štítek bez textu", async ({ page }) => {
    await page.setContent(`<main><span class="ui-badge">Aktivní</span></main>`);
    expect((await auditStatesPrefs(page)).findings).toEqual([]);

    await page.setContent(`
      <main>
        <div class="ui-skeleton" style="width:120px; height:20px"></div>
        <span class="ui-badge" style="display:inline-block; width:16px; height:16px"></span>
      </main>
    `);
    const codes = (await auditStatesPrefs(page)).findings.map((f) => f.code);
    expect(codes).toContain("stuck-skeleton");
    expect(codes).toContain("color-only-status-badge");
  });

  test("11. spacing a concentricity odhalí dotýkající se tlačítka, odznaky a nesoustředné vnořené boxy", async ({
    page,
  }) => {
    await page.setContent(`
      <style>
        .dialog-footer { display: block; }
        .ui-button { display: inline-flex; height: 40px; padding: 0 12px; border: 0; }
        .ui-plain-list { list-style: none; margin: 0; padding: 16px; border-radius: 16px; background: #222; }
        .ui-badge { display: inline-flex; height: 24px; padding: 0 8px; border: 1px solid #555; border-radius: 999px; }
        .ui-detail-list { margin: 0; padding: 8px; border-radius: 12px; background: #333; height: 48px; }
      </style>
      <div class="dialog-footer"><button class="ui-button">Zrušit</button><button class="ui-button">Spustit</button></div>
      <ul class="ui-plain-list">
        <li><span class="ui-badge">Odstranit volno</span></li>
        <li><span class="ui-badge">Odstranit volno</span></li>
      </ul>
      <div class="ui-plain-list">
        <dl class="ui-detail-list"><dt>Kód</dt><dd>HB</dd></dl>
      </div>
    `);
    const spacingCodes = (await auditSpacing(page)).findings.map((f) => f.code);
    expect(spacingCodes).toContain("adjacent-buttons-touching");
    expect(spacingCodes).toContain("dialog-footer-missing-form-actions");
    expect(spacingCodes).toContain("adjacent-list-badges-touching");

    const concentricityCodes = (await auditConcentricity(page)).findings.map((f) => f.code);
    expect(concentricityCodes.some((code) => code.startsWith("non-concentric-"))).toBe(true);
  });
});
