import { redirect } from "next/navigation";
import { currentUser, homeFor } from "@/lib/session.ts";
import { staffState } from "@/lib/staff.ts";
import StaffScreen from "@/components/StaffScreen.tsx";

export const metadata = { title: "My schedule | ShifaCare" };

export default async function Page() {
  const session = await currentUser();
  if (!session) redirect("/");
  if (session.user.role !== "doctor") redirect(homeFor(session.user.role));
  return <StaffScreen mode="doctor" name={session.user.name} initial={await staffState(session.db, session.user.doctorId ?? -1)} />;
}
