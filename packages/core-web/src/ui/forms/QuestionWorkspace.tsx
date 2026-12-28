import type { ReactNode } from "react";

import {
  ArrowDown,
  ArrowUp,
  Circle,
  CircleAlert,
  CircleCheck,
  Copy,
  Plus,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { NavigationButton } from "../navigation/NavigationButton";
import { useScrollEdges } from "../navigation/scroll-edges";
import { Input } from "./Input";
import { SelectionButton } from "./SelectionButton";

// pro volby jedne otazky, pro filtr seznamu pouzij ChoiceGroup.
export function AnswerOptions({
  values,
  onChange,
  minimum = 1,
  maximum,
  maxLength,
  unique = true,
  multiple = false,
  correct,
}: {
  values: string[];
  onChange: (options: string[], correct: number) => void;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  unique?: boolean;
  multiple?: boolean;
  correct?: number;
}) {
  const { t } = useTranslation();
  const Mark = multiple ? Square : Circle;
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const [error, setError] = useState(false);
  const replace = (start: number, count: number, items: string[]) => {
    const next = [...values];
    next.splice(start, count, ...items);
    const invalid =
      (maximum != null && next.length > maximum) ||
      (maxLength != null && next.some((item) => item.length > maxLength));
    setError(invalid);
    if (invalid) return;
    const selected = correct ?? -1;
    const shifted =
      selected < start ? selected : selected < start + count ? -1 : selected + items.length - count;
    onChange(next, shifted);
    const focusIndex = Math.min(start + Math.max(0, items.length - 1), next.length - 1);
    requestAnimationFrame(() => inputs.current.get(focusIndex)?.focus());
  };
  return (
    <div className="ui-question-options">
      {values.map((value, index) => {
        const label = t("questions.option", { number: index + 1 });
        const duplicate =
          unique &&
          value.trim() &&
          values.slice(0, index).some((option) => option.trim() === value.trim());
        return (
          <div className="ui-question-option" key={label}>
            {correct === undefined ? (
              <Mark size={17} aria-hidden="true" />
            ) : (
              <SelectionButton
                selected={correct === index}
                variant="quiet"
                title={t("questions.correct", { number: index + 1 })}
                aria-label={t("questions.correct", { number: index + 1 })}
                onClick={() => onChange(values, index)}
              >
                {correct === index ? (
                  <CircleCheck aria-hidden="true" />
                ) : (
                  <Circle aria-hidden="true" />
                )}
              </SelectionButton>
            )}
            <Input
              aria-label={label}
              placeholder={label}
              required
              maxLength={maxLength}
              value={value}
              ref={(element) => {
                if (element) inputs.current.set(index, element);
                else inputs.current.delete(index);
              }}
              error={duplicate ? t("questions.unique") : undefined}
              onChange={(event) => {
                setError(false);
                onChange(
                  values.map((old, i) => (i === index ? event.target.value : old)),
                  correct ?? -1,
                );
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (value.trim() && (maximum == null || values.length < maximum))
                  replace(index + 1, 0, [""]);
              }}
              onPaste={(event) => {
                const text = event.clipboardData.getData("text/plain");
                if (!/[\r\n]/.test(text)) return;
                event.preventDefault();
                const items = text
                  .split(/[\r\n]+/)
                  .map((line) => line.trim())
                  .filter(Boolean);
                if (!items.length) return;
                const emptyTail = values.slice(index + 1).every((item) => !item.trim());
                replace(index, emptyTail ? values.length - index : 1, items);
              }}
            />
            <NavigationButton
              title={t("questions.removeOption", { number: index + 1 })}
              aria-label={t("questions.removeOption", { number: index + 1 })}
              disabled={values.length <= minimum}
              onClick={() => replace(index, 1, [])}
            >
              <X aria-hidden="true" />
            </NavigationButton>
          </div>
        );
      })}
      {error && <p role="alert">{t("questions.optionLimit")}</p>}
      <div className="page-actions">
        <Button
          variant="secondary"
          aria-label={t("questions.extra")}
          disabled={maximum != null && values.length >= maximum}
          onClick={() => replace(values.length, 0, [""])}
        >
          <Plus aria-hidden="true" />
          {t("questions.extra")}
        </Button>
      </div>
    </div>
  );
}

// pro obsah a ovladani otazky, pro samotne moznosti pouzij AnswerOptions.
export function QuestionWorkspace<T extends { id: string }>({
  fields,
  maximum,
  onChange,
  create,
  complete,
  summary,
  children,
}: {
  fields: T[];
  maximum?: number;
  onChange: (fields: T[]) => void;
  create: (copy?: T) => T;
  complete: (field: T) => boolean;
  summary: (field: T) => ReactNode;
  children: (field: T, update: (patch: Partial<T>) => void) => ReactNode;
}) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState(fields[0]?.id);
  const index = Math.max(
    0,
    fields.findIndex((field) => field.id === current),
  );
  const field = fields[index];
  const editor = useRef<HTMLDivElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const outlineEdges = useScrollEdges(outline);
  if (!field) return <Button onClick={() => onChange([create()])}>{t("questions.add")}</Button>;
  const select = (id: string) => {
    setCurrent(id);
    requestAnimationFrame(() => {
      outline.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
      editor.current?.querySelector<HTMLElement>("input:not([type=hidden]),textarea")?.focus();
    });
  };
  const add = (copy?: T) => {
    const item = create(copy);
    const next = [...fields];
    next.splice(copy ? index + 1 : fields.length, 0, item);
    onChange(next);
    select(item.id);
  };
  const move = (step: number) => {
    const next = [...fields];
    next.splice(index, 1);
    next.splice(index + step, 0, field);
    onChange(next);
  };
  const remove = () => {
    const next = fields.filter((item) => item.id !== field.id);
    onChange(next);
    const adjacent = next[Math.min(index, next.length - 1)];
    if (adjacent) select(adjacent.id);
  };
  const update = (patch: Partial<T>) =>
    onChange(fields.map((item) => (item.id === field.id ? { ...item, ...patch } : item)));
  const actions = [
    { label: t("questions.up"), icon: ArrowUp, disabled: index === 0, run: () => move(-1) },
    {
      label: t("questions.down"),
      icon: ArrowDown,
      disabled: index === fields.length - 1,
      run: () => move(1),
    },
    {
      label: t("questions.duplicate"),
      icon: Copy,
      disabled: maximum != null && fields.length >= maximum,
      run: () => add(field),
    },
    { label: t("questions.delete"), icon: Trash2, disabled: fields.length <= 1, run: remove },
  ];
  return (
    <div className="ui-question-workspace">
      <div className="ui-question-layout">
        <div className="ui-question-outline">
          <div ref={outlineEdges} className="ui-question-index">
            {fields.map((item, i) => (
              <SelectionButton
                variant="row"
                key={item.id}
                selected={item.id === field.id}
                onClick={() => select(item.id)}
              >
                <span className="ui-question-number">{i + 1}</span>
                {summary(item)}
                {!complete(item) && item !== field && (
                  <CircleAlert size={16} aria-label={t("questions.incomplete")} />
                )}
              </SelectionButton>
            ))}
          </div>
          <Button
            variant="secondary"
            disabled={maximum != null && fields.length >= maximum}
            onClick={() => add()}
          >
            <Plus aria-hidden="true" />
            {t("questions.add")}
          </Button>
        </div>
        <div ref={editor} className="ui-question-focus">
          <div className="ui-question-toolbar">
            <h4>{t("questions.question", { number: index + 1 })}</h4>
            <div className="page-actions">
              {actions.map(({ label, icon: Icon, disabled, run }) => (
                <NavigationButton
                  key={label}
                  aria-label={label}
                  title={label}
                  disabled={disabled}
                  onClick={run}
                >
                  <Icon aria-hidden="true" />
                </NavigationButton>
              ))}
            </div>
          </div>

          {children(field, update)}
        </div>
      </div>
    </div>
  );
}
