import type { AuditEventRead } from "@bod/api-client/types.gen";

// do mezipameti protokolu patri pouze metadata, i kdyz starsi server vrati vice
export function auditMetadata(event: AuditEventRead) {
  return {
    id: event.id,
    actor_user_id: event.actor_user_id,
    actor_role_code: event.actor_role_code,
    event_code: event.event_code,
    operation: event.operation,
    entity_type: event.entity_type,
    entity_id: event.entity_id,
    created_at: event.created_at,
  };
}

export type AuditMetadata = ReturnType<typeof auditMetadata>;
