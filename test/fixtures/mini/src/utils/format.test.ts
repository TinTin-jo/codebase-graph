import { formatName } from "./format";

if (formatName("  ada ") !== "ada") {
  throw new Error("formatName should trim");
}
