import { App } from "./ui/App";

export function main(): void {
  console.log(App());
  import("./lazy").then((m) => console.log(m.run()));
}
