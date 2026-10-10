import { UserCard } from "./UserCard";
import { createUser } from "../services/userService";

export function App(): JSX.Element {
  const users = [createUser("ada"), createUser("linus")];
  return (
    <main>
      {users.map((u) => (
        <UserCard user={u} />
      ))}
      <UserCard user={createUser("guest")} />
    </main>
  );
}
