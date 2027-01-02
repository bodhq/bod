export const auditRuleIds = [
  "spacing",
  "concentricity",
  "hierarchy",
  "brand-tokens",
  "layout-hygiene",
  "accessibility",
  "focus-keyboard",
  "motion-stability",
  "i18n-readability",
  "states-prefs",
] as const;

export type AuditRuleId = (typeof auditRuleIds)[number];

export type Severity = "error" | "warning";

export type AuditFinding = {
  rule: AuditRuleId;
  code: string;
  severity: Severity;
  selector: string;
  message: string;
  measured?: string;
  expected?: string;
};

export type RuleAuditResult = {
  rule: AuditRuleId;
  checked: number;
  elements: number;
  findings: AuditFinding[];
};

export type PreferencePreset = {
  theme?: "light" | "dark";
  corners?: "subtle" | "soft" | "round";
  density?: "compact" | "standard" | "relaxed";
  highContrast?: boolean;
  reduceMotion?: boolean;
  fontScalePercent?: 100 | 200;
  textSpacing?: boolean;
};

export type ScreenAuditOptions = {
  rules?: readonly AuditRuleId[];
  /** Vyžaduje právě jednu viditelnou h1 (vypnout u izolovaných komponentových ukázek). */
  requireSingleH1?: boolean;
  /** Zda spustit i interaktivní kontrolu fokusu klávesnicí (Tab). */
  checkFocusTraversal?: boolean;
  /** Zda spustit kontrolu 200% písma a WCAG 1.4.12 text-spacingu. */
  checkTextZoom?: boolean;
  /** Zda spustit kontrolu soustřednosti a rozestupů napříč všemi corner/density presety. */
  sweepPreferences?: boolean;
  /** Povolí viditelné skeletony (pouze pro izolační fixtures testující loading stav). */
  allowSkeletons?: boolean;
};

export type ScreenAuditReport = {
  screen: string;
  role?: string;
  viewport: { width: number; height: number };
  preferences: PreferencePreset;
  results: RuleAuditResult[];
  pageErrors: string[];
  consoleErrors: string[];
  totalChecks: number;
  totalElements: number;
  totalFindings: number;
};
