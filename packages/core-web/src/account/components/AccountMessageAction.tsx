import { useExtension } from "../../modules/extensions";

export interface AccountMessageProps {
  userId: string;
  name: string;
  onNavigate: () => void;
}

export function AccountMessageAction(props: AccountMessageProps) {
  const Message = useExtension("account.direct-message");
  return Message ? <Message {...props} /> : null;
}
