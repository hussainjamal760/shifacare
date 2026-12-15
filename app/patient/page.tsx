import { redirect } from "next/navigation";
import { currentUser, homeFor } from "@/lib/session.ts";
import { patientState } from "@/lib/assistant.ts";
import PatientScreen from "@/components/PatientScreen.tsx";

export const metadata = { title: "My visits | ShifaCare" };

export default async function Page() {
  const session = await currentUser();
  if (!session) redirect("/");
  if (session.user.role !== "patient") redirect(homeFor(session.user.role));
  return <PatientScreen initial={await patientState(session.db, session.user)} />;
}
