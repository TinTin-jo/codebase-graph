import { User } from "@/models";
import type { Order } from "@/models";
import * as fmt from "../utils/format";
import { listOrders } from "./orderService";

export function createUser(name: string): User {
  return new User(fmt.formatName(name));
}

export function describeUser(user: User): string {
  const orders: Order[] = listOrders(user);
  return `${user.greet()} (${orders.length} orders)`;
}
