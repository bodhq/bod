import type { ConversationView } from "@bod/api-client";

import { Avatar, useAuthUser } from "@bod/core";
import { Users } from "lucide-react";

export function GroupMark({ conversation }: { conversation: ConversationView }) {
  const user = useAuthUser();
  const faces = conversation.participants
    ?.filter((person) => person.id !== user?.id && person.avatar_url)
    .slice(0, 2);
  if (faces?.length === 2) {
    return (
      <span className="communication-group-faces" aria-hidden="true">
        {faces.map((person) => (
          <Avatar key={person.id} name={person.name} src={person.avatar_url} />
        ))}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="communication-group-icon">
      <Users size={20} />
    </span>
  );
}
