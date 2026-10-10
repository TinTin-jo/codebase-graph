export class User {
  constructor(public name: string) {}

  greet(): string {
    return `Hello, ${this.name}`;
  }
}
