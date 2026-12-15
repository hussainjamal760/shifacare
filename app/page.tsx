import { clinicToday } from "@/lib/dates.ts";
import { getDb } from "@/lib/db.ts";
import { listDoctors, takenSlots, workingDays } from "@/lib/booking.ts";
import { currentUser, homeFor } from "@/lib/session.ts";
import Home from "@/components/Home.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  const days = workingDays(5);
  // The page still opens if the database is slow or down; the login form then explains the problem.
  const [session, clinic] = await Promise.all([
    currentUser().catch(() => null),
    getDb().then(async (db) => ({ doctors: await listDoctors(db), taken: await takenSlots(db, days) })).catch((error) => { console.error(error); return { doctors: [], taken: [] }; }),
  ]);
  return <Home clinicDate={clinicToday()} days={days} {...clinic} signedIn={session ? { name: session.user.name, to: homeFor(session.user.role) } : null} />;
}
