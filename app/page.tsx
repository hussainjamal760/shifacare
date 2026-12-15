import { clinicToday } from "@/lib/dates.ts";
import { getDb } from "@/lib/db.ts";
import { listDoctors } from "@/lib/booking.ts";
import { currentUser, homeFor } from "@/lib/session.ts";
import Home from "@/components/Home.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  // The page still opens if the database is slow or down; the login form then explains the problem.
  const [session, doctors] = await Promise.all([
    currentUser().catch(() => null),
    getDb().then(listDoctors).catch((error) => { console.error(error); return []; }),
  ]);
  return <Home clinicDate={clinicToday()} doctors={doctors} signedIn={session ? { name: session.user.name, to: homeFor(session.user.role) } : null} />;
}
