import { createOrder, type Order } from "@/models";
import type { User } from "@/models";
import { createUser } from "./userService";

export function listOrders(user: User): Order[] {
  return [createOrder(1, user), createOrder(2, user)];
}

export function guestOrders(): Order[] {
  return listOrders(createUser("guest"));
}
