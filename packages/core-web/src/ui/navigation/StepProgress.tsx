import { Check } from "lucide-react";
import { type CSSProperties, useId } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "./NavigationButton";

// pro usporadane faze ulohy, pro rovnocenne cile pouzij SubNavigation. ovladace kroku nezdvojuj
// dalsi radou filtru.
export function StepProgress({
  steps,
  current,
  completed,
  onChange,
  disabled = false,
  label,
  compactOnNarrow = false,
  density = "default",
}: {
  steps: readonly string[];
  current: number;
  // volna navigace vyzaduje skutecne dokonceni; samotna navsteva kroku nestaci
  completed?: readonly boolean[];
  onChange?: (index: number) => void;
  disabled?: boolean | ((index: number) => boolean);
  label?: string;
  compactOnNarrow?: boolean;
  density?: "default" | "compact";
}) {
  const { t } = useTranslation();
  const id = useId();
  if (!steps.length) return null;
  const active = current >= 0 && current < steps.length;
  const isComplete = (index: number) =>
    completed ? completed[index] === true : !onChange && index < current;
  return (
    <div className="step-progress-wrap">
      <p
        className={density === "compact" ? "sr-only" : "step-progress-caption"}
        aria-live="polite"
        aria-atomic="true"
      >
        {active
          ? t("steps.position", { current: current + 1, total: steps.length })
          : steps.every((_, index) => isComplete(index))
            ? t("steps.finished")
            : t("steps.overview")}
      </p>
      <ol
        className="step-progress"
        data-compact={compactOnNarrow || density === "compact" || undefined}
        data-density={density}
        data-interactive={!!onChange || undefined}
        style={{ "--step-count": steps.length } as CSSProperties}
        aria-label={label ?? t("steps.label")}
      >
        {steps.map((title, index) => {
          const done = isComplete(index);
          const showStatus = !onChange || !!completed || current === index;
          const statusId = `${id}-${index}`;
          const content = (
            <>
              <span className="step-progress-number" aria-hidden="true">
                {done ? <Check /> : index + 1}
              </span>
              <span className="step-progress-title">{title}</span>
              {showStatus && (
                <span id={statusId} className="sr-only" aria-hidden={!!onChange || undefined}>
                  {t(
                    done
                      ? "steps.complete"
                      : current === index
                        ? "steps.current"
                        : "steps.incomplete",
                  )}
                </span>
              )}
            </>
          );
          return (
            <li
              key={title}
              aria-current={current === index ? "step" : undefined}
              data-complete={done}
            >
              {onChange ? (
                <NavigationButton
                  size="default"
                  className="step-progress-link"
                  aria-describedby={showStatus ? statusId : undefined}
                  disabled={typeof disabled === "function" ? disabled(index) : disabled}
                  onClick={() => onChange(index)}
                >
                  {content}
                </NavigationButton>
              ) : (
                <div className="step-progress-link">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
