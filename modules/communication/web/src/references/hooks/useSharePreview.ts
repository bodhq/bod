import type { ReferencePreviewInput } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";

import { referenceQueries } from "../api";

export function useSharePreview(body: ReferencePreviewInput, announce: boolean, enabled: boolean) {
  const { conversation_id, source_id, source_type } = body;
  const ready = enabled && !!conversation_id && !!source_id;
  const reference = useQuery({
    ...referenceQueries.preview(body),
    enabled: ready && !announce,
  });
  const announcement = useQuery({
    ...referenceQueries.announcement({ conversation_id, assignment_id: source_id }),
    enabled: ready && announce && source_type === "school_assignments",
  });
  if (announce) {
    const result = announcement.data;
    const approved =
      result?.confirmation_available &&
      result.assignment_id === source_id &&
      result.conversation_id === conversation_id &&
      !result.conflicts?.length;
    const revision = approved ? result.revision : null;
    return {
      preview: announcement,
      approved: ready && !!revision && !announcement.isFetching && !announcement.error,
      revision,
      reason: result?.conflicts?.[0]?.reason,
    };
  }
  const result = reference.data;
  return {
    preview: reference,
    approved:
      ready &&
      !reference.isFetching &&
      !reference.error &&
      result?.sharing_available &&
      result.source_accessible &&
      result.audience_checked &&
      result.source_id === source_id &&
      result.conversation_id === conversation_id &&
      result.source_type === source_type,
    revision: null,
    reason: result?.blocked_reason,
  };
}
