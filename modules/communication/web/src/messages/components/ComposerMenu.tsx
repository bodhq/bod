import type { DraftRecord } from "./ChatSession";

import { ActionDropdown, MenuAction, NavigationButton, useTranslation } from "@bod/core";
import { AtSign, ImagePlus, Paperclip, Plus } from "lucide-react";

import { ReferencePicker } from "../../references/components/ReferencePicker";
import { recordIcons } from "../../references/record-icons";

export function ComposerMenu({
  conversationId,
  references,
  onAttach,
  onGroup,
  canUpload,
  disabled,
  onFiles,
  onPhotos,
  onMention,
}: {
  conversationId: string;
  references: boolean;
  onAttach: (record: DraftRecord) => void;
  onGroup?: () => void;
  canUpload: boolean;
  disabled: boolean;
  onFiles: () => void;
  onPhotos: () => void;
  onMention?: () => void;
}) {
  const { t } = useTranslation("communication");
  return (
    <ReferencePicker
      conversationId={conversationId}
      enabled={references}
      onAttach={onAttach}
      renderTrigger={(records) => (
        <ActionDropdown
          label={t("workspace.addToMessage")}
          trigger={(props) => (
            <NavigationButton
              {...props}
              aria-label={t("workspace.addToMessage")}
              title={t("workspace.addToMessage")}
              disabled={disabled}
            >
              <Plus size={20} />
            </NavigationButton>
          )}
        >
          {(close) => (
            <>
              {canUpload && (
                <>
                  <MenuAction
                    aria-label={t("attachFiles")}
                    disabled={disabled}
                    onClick={() => {
                      close();
                      onFiles();
                    }}
                  >
                    <Paperclip size={18} />
                    {t("attachFiles")}
                  </MenuAction>
                  <MenuAction
                    aria-label={t("workspace.attachPhoto")}
                    disabled={disabled}
                    onClick={() => {
                      close();
                      onPhotos();
                    }}
                  >
                    <ImagePlus size={18} />
                    {t("workspace.attachPhoto")}
                  </MenuAction>
                </>
              )}
              {onMention && (
                <MenuAction
                  aria-label={t("chat.mentions")}
                  disabled={disabled}
                  onClick={() => {
                    close();
                    onMention();
                  }}
                >
                  <AtSign size={18} />
                  {t("chat.mentions")}
                </MenuAction>
              )}
              {onGroup && (
                <MenuAction
                  aria-label={t("shared.mention")}
                  onClick={() => {
                    close();
                    onGroup();
                  }}
                >
                  <AtSign size={17} />
                  {t("shared.mention")}
                </MenuAction>
              )}
              {records.length > 0 && (
                <span className="communication-menu-heading">{t("references.records")}</span>
              )}
              {records.map(({ type, label, open }) => {
                const Icon = recordIcons[type];
                return (
                  <MenuAction
                    key={type}
                    aria-label={label}
                    disabled={disabled}
                    onClick={() => {
                      close();
                      open();
                    }}
                  >
                    <Icon aria-hidden="true" size={18} />
                    {label}
                  </MenuAction>
                );
              })}
            </>
          )}
        </ActionDropdown>
      )}
    />
  );
}
