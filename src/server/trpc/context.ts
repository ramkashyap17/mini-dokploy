import type { IncomingHttpHeaders } from "http";
import type { CreateNextContextOptions } from "@trpc/server/adapters/next";
import { auth } from "../auth";

function headersFromNode(nodeHeaders: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(nodeHeaders)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

export async function createContext({ req }: CreateNextContextOptions) {
  const session = await auth.api.getSession({
    headers: headersFromNode(req.headers),
  });

  return {
    session,
    user: session?.user ?? null,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
