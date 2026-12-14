import express, { type Request, type Response } from "express";
import { sendProblem } from "./problems.ts";

const readText = express.text({ type: "application/json" });

function readBody(req: Request, res: Response) {
  return new Promise<unknown>((resolve, reject) => {
    readText(req, res, (error?: unknown) => {
      if (error instanceof Error) reject(error);
      else if (error != null) reject(new Error("Request body could not be read"));
      else resolve(req.body);
    });
  });
}

/** The JSON object of the request, or `undefined` after sending `invalid-json` / `validation`. */
export async function readJsonObject(
  req: Request,
  res: Response,
): Promise<Record<string, unknown> | undefined> {
  let body: unknown;
  if (req.is("application/json")) {
    const raw = await readBody(req, res);
    try {
      body = JSON.parse(typeof raw === "string" ? raw : "");
    } catch {
      sendProblem(res, "invalid-json", "The request body is not valid JSON.");
      return undefined;
    }
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    sendProblem(res, "validation", "The request body must be a JSON object.", {
      errors: [{ pointer: "", detail: "Send a JSON object with Content-Type application/json." }],
    });
    return undefined;
  }
  return Object.fromEntries(Object.entries(body));
}

type Issue = { path: PropertyKey[]; message: string };

/** Sends `validation` listing every issue of a failed zod parse together. */
export function sendIssues(res: Response, issues: Issue[]) {
  sendProblem(res, "validation", "The request has invalid fields.", {
    errors: issues.map(({ path, message }) => ({
      pointer: path.map((p) => `/${String(p).replace(/~/g, "~0").replace(/\//g, "~1")}`).join(""),
      detail: message,
    })),
  });
}
