import type { MessageReference, MessageShape } from "@bod/core";

export const cs = {
  "audit.conversation_created": "Založení konverzace",
  "audit.message_sent": "Odeslání zprávy",
  "audit.message_edited": "Úprava zprávy",
  "audit.message_deleted": "Odstranění zprávy",
  "audit.message_pin": "Změna připnutí zprávy",
  "audit.message_bookmark": "Změna uložení zprávy",
  "audit.reaction_added": "Přidání reakce",
  "audit.reaction_removed": "Odebrání reakce",
  "audit.membership_changed": "Změna účastníků konverzace",
  "audit.read_changed": "Změna stavu přečtení",
  "audit.team_created": "Založení týmu",
  "audit.team_archived": "Archivace týmu",
  "audit.team_restored": "Obnovení týmu",
  "audit.team_membership_changed": "Změna členství v týmu",
  "audit.team_owner_added": "Přidání vlastníka",
  "audit.team_owner_transferred": "Předání vlastnictví",
  "audit.team_membership_synced": "Synchronizace členů týmu",
  "audit.team_membership_adopted": "Převzetí členství v týmu",
  "audit.channel_created": "Založení kanálu",
  "audit.channel_permission_changed": "Změna oprávnění kanálu",
} as const;

export const en = {
  "audit.conversation_created": "Conversation created",
  "audit.message_sent": "Message sent",
  "audit.message_edited": "Message edited",
  "audit.message_deleted": "Message deleted",
  "audit.message_pin": "Message pin changed",
  "audit.message_bookmark": "Message bookmark changed",
  "audit.reaction_added": "Reaction added",
  "audit.reaction_removed": "Reaction removed",
  "audit.membership_changed": "Conversation membership changed",
  "audit.read_changed": "Read status changed",
  "audit.team_created": "Team created",
  "audit.team_archived": "Team archived",
  "audit.team_restored": "Team restored",
  "audit.team_membership_changed": "Team membership changed",
  "audit.team_owner_added": "Owner added",
  "audit.team_owner_transferred": "Ownership transferred",
  "audit.team_membership_synced": "Team membership synced",
  "audit.team_membership_adopted": "Team membership adopted",
  "audit.channel_created": "Channel created",
  "audit.channel_permission_changed": "Channel permissions changed",
} satisfies MessageShape<typeof cs>;

export const auditTitles = Object.fromEntries(
  (Object.keys(cs) as (keyof typeof cs)[]).map((key) => [
    key.replace("audit.", "communication."),
    { namespace: "communication", key } satisfies MessageReference,
  ]),
);
