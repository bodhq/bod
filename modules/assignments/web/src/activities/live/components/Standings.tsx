import type { LeaderboardEntry } from "@bod/api-client";

import { NavigationButton, useTranslation } from "@bod/core";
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
                animationDelay: all ? `${Math.min(index, 6) * 70}ms` : `${(3 - rank) * 180}ms`,
              }}
            >
              <strong>{rank}</strong>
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
