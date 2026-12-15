import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb, type Db } from "./db.ts";
import { findUser } from "./booking.ts";
import type { Role, User } from "./types.ts";

const COOKIE = "shifacare_session";
const WEEK = 60 * 60 * 24 * 7;

function secret(): string {
  const value = process.env.SESSION_SECRET?.trim();
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "local-development-only";
}
const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export async function startSession(userId: number) {
  const body = `${userId}.${Math.floor(Date.now() / 1000) + WEEK}`;
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: WEEK });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in user, read from the signed cookie. Nothing the browser sends elsewhere can change who this is. */
export async function currentUser(): Promise<{ db: Db; user: User } | null> {
  const [id, expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!signature) return null;
  const expected = Buffer.from(sign(`${id}.${expires}`)), given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given) || Number(expires) < Date.now() / 1000) return null;
  const db = await getDb();
  const found = await findUser(db, { id: Number(id) });
  if (!found) return null;
  const { passwordHash: _, ...user } = found;
  return { db, user };
}

export const homeFor = (role: Role) => `/${role}`;

const problem = (status: number, error: string) => Response.json({ error }, { status });

/** Wraps an API route: checks the role, and turns unexpected failures into one clear message. */
export function forRole<C>(role: Role, run: (s: { db: Db; user: User }, request: Request, context: C) => Promise<Response>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      const session = await currentUser();
      if (!session) return problem(401, "You are logged out. Log in again to continue.");
      if (session.user.role !== role) return problem(403, "This account can't open that.");
      return await run(session, request, context);
    } catch (error) {
      console.error(error);
      return problem(500, "The clinic system didn't respond. Nothing was changed. Try again.");
    }
  };
}
