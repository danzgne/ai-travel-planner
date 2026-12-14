import { createHash, randomBytes } from "node:crypto";
import type { Request } from "express";

export const SESSION_DAYS = 30;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A fresh token for the client and the hash the store keeps. */
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function bearerToken(req: Request): string | undefined {
  return /^Bearer +([^\s]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
}
