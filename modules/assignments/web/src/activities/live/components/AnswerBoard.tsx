import type { LiveProjection, StudentLiveRead } from "@bod/api-client";
import type { useLiveAnswer } from "../hooks/useLiveAnswer";

import { Button, ErrorState, ProgressMeter, useTranslation } from "@bod/core";
import { Check } from "lucide-react";

export function AnswerBoard({
  state,
  player,
  results,
}: {
  state: LiveProjection | StudentLiveRead;
  player?: ReturnType<typeof useLiveAnswer>;
  results: boolean;
}) {
  const { t } = useTranslation("assignments");
  const question = state.question;
  if (!question) return null;
  const counts = results ? state.response_distribution : null;
  const total = Object.values(counts ?? {}).reduce((sum, n) => sum + n, 0);
  return (
    <div className="live-board">
      <h2 className="live-prompt" data-long={question.prompt.length > 105}>
        {question.prompt}
      </h2>
      {player && !results && <p>{t("game.tap")}</p>}
      <div
        className="live-choices"
        data-results={results}
        data-short={
          question.options.length <= 4 && question.options.every((option) => option.length <= 12)
        }
        data-compact={question.options.length > 4}
      >
        {question.options.map((option, i) => {
          const answer = (
            <span className="live-answer">
              <span className="live-letter">{String.fromCharCode(65 + i)}</span>
              <span>{option}</span>
            </span>
          );
          if (!results && player)
            return (
              <Button
                key={option}
                size="tile"
                variant="secondary"
                isLoading={player.pending && player.selected === option}
                disabled={player.pending || (player.uncertain && player.selected !== option)}
                onClick={() => player.submit(option)}
              >
                {answer}
              </Button>
            );
          const correct = results && option === state.revealed_correct_option;
          const chosen = results && option === player?.accepted;
          const count = counts?.[option] ?? 0;
          return (
            <div key={option} className="live-result" data-correct={correct} data-selected={chosen}>
              {answer}
              {results && (
                <div className="live-marks">
                  {chosen && <span>{t("game.pick")}</span>}
                  {correct && (
                    <span>
                      <Check aria-hidden="true" />
                      {t("game.right")}
                    </span>
                  )}
                  {counts && (
                    <strong>
                      {t("game.distribution", {
                        count,
                        percent: total ? Math.round((count * 100) / total) : 0,
                      })}
                    </strong>
                  )}
                </div>
              )}
              {counts && <ProgressMeter label={option} value={count} max={Math.max(1, total)} />}
            </div>
          );
        })}
      </div>
      {player?.error && !results && <ErrorState error={player.error} />}
      {player?.uncertain && !results && <p role="alert">{t("game.retry")}</p>}
    </div>
  );
}
