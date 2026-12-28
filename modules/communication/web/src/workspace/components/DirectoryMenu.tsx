import { ActionDropdown, MenuAction, NavigationButton } from "@bod/core";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";

// pro prepnuti sekce primo v nadpisu uzkeho panelu
export function DirectoryMenu({
  title,
  label,
  value,
  options,
  onChange,
}: {
  title: string;
  label: string;
  value: string;
  options: { id: string; label: string; icon: LucideIcon }[];
  onChange: (id: string) => void;
}) {
  return (
    <ActionDropdown
      align="start"
      label={label}
      trigger={(props) => (
        <NavigationButton
          {...props}
          className="communication-inbox-title"
          size="default"
          aria-label={label}
          title={title}
        >
          <span>{title}</span>
          <ChevronDown size={16} />
        </NavigationButton>
      )}
    >
      {(close) =>
        options.map(({ id, label: option, icon: Icon }) => (
          <MenuAction
            key={id}
            aria-label={option}
            aria-pressed={id === value}
            onClick={() => {
              close();
              if (id !== value) onChange(id);
            }}
          >
            <Icon size={17} />
            {option}
            {id === value && <Check size={16} />}
          </MenuAction>
        ))
      }
    </ActionDropdown>
  );
}
