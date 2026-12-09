import type { BlockWrite } from "@bod/api-client/types.gen";

import { writeBlockApiV1TimetableTeachingBlocksBlockIdCommandPut } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const blockApi = {
  saveBlock: async (blockId: string, body: BlockWrite) =>
    apiData(
      await writeBlockApiV1TimetableTeachingBlocksBlockIdCommandPut({
        client: apiClient,
        path: { block_id: blockId },
        body,
      }),
    ),
};
