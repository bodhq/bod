import type { ReactNode } from "react";

import {
  Input,
  observeScrollEdges,
  Select,
  SelectionButton,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import "./directory.css";

type Stop = {
  id: string;
  code: string;
  label: string;
  area?: string;
  category?: string;
  note?: string;
};

// pro prehled tras, naklady presunu uprav pres TransferCostField.
export function RouteDirectory({
  rooms,
  origin,
  onChange,
  disabled,
  children,
}: {
  rooms: Stop[];
  origin: Stop;
  onChange: (id: string) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation("rooms");
  const [query, filter] = useState("");
  const matchesText = textMatcher(query);
  const matches = rooms.filter((room) => matchesText([room.label, room.area].join(" ")));
  return (
    <div className="route-directory">
      <div className="route-browser">
        <div className="route-mobile-origin ui-pane-filters">
          <Select
            searchable
            label={t("routes.first")}
            value={origin.id}
            disabled={disabled}
            onValueChange={onChange}
          >
            {rooms.map((room) => (
              <option data-category={room.area ?? room.category} key={room.id} value={room.id}>
                {room.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="route-pick-origin ui-stack" data-compact="true">
          <div className="ui-pane-filters">
            <Input
              type="search"
              value={query}
              onChange={(e) => filter(e.target.value)}
              disabled={disabled}
              label={t("routes.first")}
              placeholder={t(origin.area ? "routes.search" : "plan.search")}
            />
          </div>
          <div ref={observeScrollEdges} className="route-origins">
            {!matches.length && <p role="status">{t("verified.noMatch")}</p>}
            {matches.map((room) => (
              <SelectionButton
                variant="row"
                key={room.id}
                disabled={disabled}
                selected={room.id === origin.id}
                onClick={() => {
                  if (room.id !== origin.id) onChange(room.id);
                }}
              >
                <span className="route-identity">
                  <span>{room.label}</span>
                  {room.note && <small>{room.note}</small>}
                </span>
              </SelectionButton>
            ))}
          </div>
        </div>
        <div className="route-destinations ui-stack" data-compact="true">
          {children}
        </div>
      </div>
    </div>
  );
}
