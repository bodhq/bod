import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 8: Pohyb a stabilita rozložení
 * (WCAG 2.3.3, brand/docs/interface/controls.md).
 * Ověřuje, že při omezení pohybu (prefers-reduced-motion: reduce nebo data-reduce-motion="true")
 * jsou všechny přechody a běžící animace na stránce vynulované.
 */
export async function auditMotionStability(page: Page): Promise<RuleAuditResult> {
  return page.evaluate(() => {
    const findings: AuditFinding[] = [];
    const measured = new Set<Element>();
    let checked = 0;

    const describe = (el: Element): string => {
      const path: string[] = [];
      for (let node: Element | null = el; node && path.length < 4; node = node.parentElement) {
        const index = node.parentElement
          ? Array.from(node.parentElement.children).indexOf(node) + 1
          : 1;
        path.unshift(
          `${node.localName}${node.classList[0] ? `.${node.classList[0]}` : ""}:nth-child(${index})`,
        );
      }
      return path.join(" > ");
    };

    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.reduceMotion === "true";

    const parseDurations = (raw: string): number[] =>
      raw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) =>
          part.endsWith("ms") ? Number.parseFloat(part) : Number.parseFloat(part) * 1000,
        )
        .filter(Number.isFinite);

    if (reduced) {
      for (const el of document.querySelectorAll("body *")) {
        if (!el.getClientRects().length) continue;
        const style = getComputedStyle(el);
        if (style.visibility !== "visible") continue;

        const transitions = parseDurations(style.transitionDuration);
        const maxTransition = transitions.length ? Math.max(...transitions) : 0;
        const hasActiveTransition =
          maxTransition > 1 &&
          style.transitionProperty !== "none" &&
          style.transitionProperty !== "";

        const animations = parseDurations(style.animationDuration);
        const maxAnimation = animations.length ? Math.max(...animations) : 0;
        // Standardní reduced-motion reset používá 0s nebo 0.01ms (<= 1ms)
        const hasActiveAnimation =
          maxAnimation > 1 &&
          style.animationName !== "none" &&
          style.animationPlayState !== "paused";

        if (transitions.length || animations.length) {
          measured.add(el);
          checked++;
        }

        if (hasActiveTransition) {
          findings.push({
            rule: "motion-stability",
            code: "reduced-motion-transition",
            severity: "error",
            selector: describe(el),
            message: `Při omezení pohybu zůstává aktivní transition-duration (${style.transitionDuration} na ${style.transitionProperty})`,
            measured: style.transitionDuration,
            expected: "0s",
          });
        }
        if (hasActiveAnimation) {
          findings.push({
            rule: "motion-stability",
            code: "reduced-motion-animation",
            severity: "error",
            selector: describe(el),
            message: `Při omezení pohybu zůstává aktivní animace ${style.animationName} (${style.animationDuration})`,
            measured: style.animationDuration,
            expected: "0s",
          });
        }
      }
    }

    // Zkontrolujeme, že v režimu omezení pohybu neběží neukončené Web Animations API animace
    if (reduced && typeof document.getAnimations === "function") {
      for (const anim of document.getAnimations()) {
        if (anim.playState !== "running") continue;
        const timing = anim.effect?.getComputedTiming();
        const duration = typeof timing?.duration === "number" ? timing.duration : 0;
        if (duration <= 0) continue;
        const target =
          anim.effect instanceof KeyframeEffect && anim.effect.target instanceof Element
            ? anim.effect.target
            : document.body;
        measured.add(target);
        checked++;
        findings.push({
          rule: "motion-stability",
          code: "reduced-motion-running-waapi",
          severity: "error",
          selector: describe(target),
          message: `Při omezení pohybu běží Web Animation s délkou ${duration}ms`,
          measured: `${duration}ms`,
          expected: "0ms",
        });
      }
    }

    return {
      rule: "motion-stability" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });
}
