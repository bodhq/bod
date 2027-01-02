import type { LeaderboardEntry } from "@bod/api-client";

import { NavigationButton, useTranslation } from "@bod/core";
import { Trophy } from "lucide-react";
import { useState } from "react";

export function Standings({ rows }: { rows: LeaderboardEntry[] }) {
  const { t } = useTranslation("assignments");
  const [all, setAll] = useState(false);
  // pri shode na hranici stupnu vitezu ponechame vsechny se stejnym skore
  const podium = rows.filter((row, i) => i < 3 || row.points === rows[2]?.points);
  const visible = all ? rows : podium;
  let rank = 0;
  return (
    <section className="live-standings">
      <h3>{t("activity.leaderboard")}</h3>
      <ol data-podium={!all && visible.length <= 3} key={String(all)}>
        {visible.map(({ name, points, student_id }, index) => {
          if (rows[index - 1]?.points !== points) rank = index + 1;
          return (
            <li
              key={student_id}
              data-place={rank}
              style={{
                animationDelay: all
                  ? `calc(var(--bod-motion-instant) * ${Math.min(index, 5)} / 2)`
                  : `calc(var(--bod-motion-fast) * ${Math.max(0, 3 - rank)})`,
              }}
            >
              <strong>
                {rank === 1 && <Trophy aria-hidden="true" size={20} />} {rank}
              </strong>
              <span>{name}</span>
              <strong>{t("game.score", { count: points })}</strong>
            </li>
          );
        })}
      </ol>
      {rows.length > podium.length && (
        <NavigationButton size="default" aria-expanded={all} onClick={() => setAll(!all)}>
          {t(all ? "game.less" : "game.more")}
        </NavigationButton>
      )}
    </section>
  );
}
