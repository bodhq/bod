import { useTranslation } from "@bod/core";
import { Check } from "lucide-react";

export function QuestionPreview({
  prompt,
  options,
  correct,
}: {
  prompt: string;
  options: readonly string[];
  correct?: string | null;
}) {
  const { t } = useTranslation("assignments");
  return (
    <div className="assignment-question">
      <strong>{prompt}</strong>
      <ol>
        {options.map((option, i) => (
          <li key={option} data-correct={option === correct}>
            <span aria-hidden="true">{String.fromCharCode(65 + i)}</span>
            <span>{option}</span>
            {correct === option && <Check size={18} aria-label={t("author.correct")} />}
          </li>
        ))}
      </ol>
    </div>
  );
}
