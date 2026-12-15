import { getDb } from "@/lib/db.ts";
import { findUser } from "@/lib/booking.ts";
import { checkPassword } from "@/lib/password.ts";
import { homeFor, startSession } from "@/lib/session.ts";

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json().catch(() => ({}));
    if (typeof email !== "string" || typeof password !== "string") return Response.json({ error: "Enter your email and password." }, { status: 400 });
    const user = await findUser(await getDb(), { email: email.trim().toLowerCase() });
    if (!user || !checkPassword(password, user.passwordHash)) return Response.json({ error: "Email or password is incorrect." }, { status: 401 });
    await startSession(user.id);
    return Response.json({ to: homeFor(user.role) });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "The clinic system didn't respond. Try again." }, { status: 500 });
  }
}
