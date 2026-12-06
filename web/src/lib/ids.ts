import { randomBytes } from "node:crypto";

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(5).toString("hex")}`;
}

export function newToken(): string {
  return randomBytes(12).toString("base64url");
}
