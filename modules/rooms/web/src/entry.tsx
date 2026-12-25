import {
  type FrontendModule,
  modulePage,
  NavigationLink,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { ExternalLink } from "lucide-react";

import { EquipmentRequirements } from "./equipment/components/EquipmentRequirements";
import { definition } from "./module";
import "./styles.css";

function RoomTransferLink({ from, to }: { from: string; to?: string }) {
  const { t } = useTranslation("rooms");
  const allowed = usePermissions()("rooms.manage");
  if (!allowed || !from || from === to) return null;
  const query = new URLSearchParams({ evidence: "room_distance_models", origin: from });
  if (to) query.set("destination", to);
  return (
    <NavigationLink href={`/app/rooms?${query}`} target="_blank" rel="noopener noreferrer">
      {t(to ? "routes.openDirection" : "routes.openOrigin")}
      <ExternalLink aria-hidden="true" />
    </NavigationLink>
  );
}

export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "rooms.transfer-link": RoomTransferLink,
    "rooms.equipment-requirements": EquipmentRequirements,
  },
  pages: [
    modulePage(definition, async () => (await import("./workspace/views/RoomsView")).RoomsView),
  ],
} satisfies FrontendModule;
