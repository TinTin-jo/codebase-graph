import { greet } from "./greet";

if (greet("x") !== "Hello, x") {
  throw new Error("greet failed");
}
