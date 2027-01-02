import { Button, EmojiPicker, MasterDetail, Popover } from "@bod/core";
import { SquarePen } from "lucide-react";
import { useRef } from "react";

import "../src/styles.css";
import { DirectoryPane } from "../src/workspace/components/DirectoryPane";

const sample = { chats: "Chats", search: "Search", emoji: "Emoji" };

export default function SpacingExample() {
  const list = useRef<HTMLDivElement>(null);
  return (
    <MasterDetail
      variant="workspace"
      fill
      active={false}
      navigation={
        <DirectoryPane
          title={sample.chats}
          actions={null}
          create={
            <Button size="icon" aria-label={sample.chats}>
              <SquarePen aria-hidden="true" />
            </Button>
          }
          label={sample.search}
          placeholder={sample.search}
          query=""
          onInput={() => {}}
          onSearch={() => {}}
          ready
          list={list}
        >
          <span>{sample.chats}</span>
        </DirectoryPane>
      }
    >
      <Popover
        size="compact"
        label={sample.emoji}
        trigger={(props) => <button {...props}>{sample.emoji}</button>}
      >
        {() => <EmojiPicker onSelect={() => {}} />}
      </Popover>
    </MasterDetail>
  );
}
