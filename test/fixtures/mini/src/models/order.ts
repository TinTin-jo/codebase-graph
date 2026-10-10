import type { User } from "./user";

export interface Order {
  id: number;
  owner: User;
}

export function createOrder(id: number, owner: User): Order {
  return { id, owner };
}
