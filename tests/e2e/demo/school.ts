import { test } from "@playwright/test";

export function useDemoSchool() {
  // Přihlášená česká demo škola s konverzacemi. Relace zůstává mimo repozitář.
  const state = process.env.BOD_DEMO_STORAGE_STATE;
  test.skip(!state, "Vyžaduje lokální demo relaci v BOD_DEMO_STORAGE_STATE");
  test.use({ storageState: state, contextOptions: { reducedMotion: "reduce" }, locale: "cs-CZ" });
}
