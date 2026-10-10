import type { User } from "@/models";
import { formatName } from "@/utils/format";

export function UserCard({ user }: { user: User }): JSX.Element {
  return <div className="user-card">{formatName(user.name)}</div>;
}
