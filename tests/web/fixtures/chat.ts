import type {
  ChannelMemberCapabilities,
  ChannelRead,
  ConversationView,
  MemberRead,
  MessageSearchResult,
  MessageView,
  SharedPage,
  TeamMemberRead,
  TeamRead,
} from "@bod/api-client";

const created_at = "2026-09-10T09:00:00Z";
const participants = [
  {
    id: "viewer",
    handle: "spravce",
    name: "Jan Malý",
    display_label: "Jan Malý",
    can_start_dm: false,
  },
  { id: "eva", handle: "eva", name: "Eva Bílá", display_label: "Eva Bílá", can_start_dm: true },
];
const members: MemberRead[] = participants.map(({ id, ...person }) => ({
  ...person,
  user_id: id,
  joined_at: created_at,
}));
const question: MessageView = {
  id: "question",
  conversation_id: "club",
  sent_by: "eva",
  body: "Kde se sejdeme?",
  sequence: 1,
  created_at,
  pinned: true,
  reactions: [{ emoji: "👍", count: 1, mine: true }],
};
const answer: MessageView = {
  id: "answer",
  conversation_id: "club",
  sent_by: "viewer",
  body: "U hlavního vchodu.",
  sequence: 2,
  created_at: "2026-09-10T09:03:00Z",
  reply_to_id: question.id,
};
const chat: ConversationView = {
  id: "club",
  participants,
  kind: "group",
  title: "Čtenářský klub",
  created_at,
  created_by: "viewer",
  latest_sequence: 2,
  unread_count: 0,
  last_activity_at: answer.created_at,
  last_message: { ...answer, deleted_at: null, has_attachments: false, sender_name: "Jan Malý" },
};

const team: TeamRead = {
  id: "reading",
  name: "Čtenáři",
  kind: "project",
  revision: "b".repeat(64),
  created_at,
  created_by: "viewer",
  my_role: "owner",
  can_manage: true,
  context_date: null,
  group_id: null,
  school_year_id: null,
  subject_id: null,
};
const channel: ChannelRead = {
  team_id: team.id,
  name: "Doporučená četba",
  id: "books",
  conversation_id: "shelf",
  created_at,
  created_by: "viewer",
  revision: "c".repeat(64),
  can_manage: true,
  can_read: true,
};
const shelf: ConversationView = {
  id: channel.conversation_id,
  title: channel.name,
  kind: "group",
  created_at,
  created_by: "viewer",
  channel: {
    archived: false,
    can_manage: true,
    can_moderate: true,
    can_pin: true,
    can_write: true,
    channel_id: channel.id,
    channel_name: channel.name,
    team_id: team.id,
    team_name: team.name,
  },
};
const teamMembers: TeamMemberRead[] = members.map((member) => ({
  ...member,
  role: member.user_id === "viewer" ? "owner" : "member",
}));
const capabilities: ChannelMemberCapabilities[] = teamMembers.map(({ role, user_id }) => ({
  role,
  user_id,
  can_read: true,
  can_write: true,
  can_pin: role === "owner",
  can_moderate: role === "owner",
  origin: role === "owner" ? "owner" : "channel",
}));
const result: MessageSearchResult = {
  ...question,
  id: "summer",
  body: "Čtení na prázdniny",
  sender_name: "Eva Bílá",
  has_attachments: false,
};

export function chatResult({ pathname, searchParams }: URL) {
  switch (pathname) {
    case "/api/v1/communication/search/messages":
      if (searchParams.get("author_id") !== "eva" || searchParams.get("has_attachments") === "true")
        return [];
      return result.body.includes(searchParams.get("q") ?? "") ? [result] : [];
    case "/api/v1/communication/teams":
      return [team];
    case "/api/v1/communication/teams/reading/channels":
      return [channel];
    case "/api/v1/communication/teams/reading/members":
      return teamMembers;
    case "/api/v1/communication/teams/reading/history":
      return [];
    case "/api/v1/communication/teams/reading/channels/books/permissions":
      return capabilities;
    case "/api/v1/communication/conversations":
      return searchParams.get("scope") === "channels" ? [shelf] : [chat];
    case "/api/v1/communication/conversations/club/shared":
      return {
        items: [
          {
            kind: "file",
            filename: "Četba.pdf",
            created_at,
            sent_by: "eva",
            message_id: question.id,
          },
        ],
        next_offset: null,
      } satisfies SharedPage;
    case "/api/v1/communication/conversations/club/members":
      return members;
    case "/api/v1/communication/conversations/club/messages":
      return [answer, question];
    case "/api/v1/communication/messages/question":
      return question;
  }
}
