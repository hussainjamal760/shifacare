"use client";
import { useState } from "react";
import { Brand, ClinicDate } from "./parts.tsx";

export default function AppHeader({ clinicDate, name }: { clinicDate: string; name: string }) {
  const [leaving, setLeaving] = useState(false);
  async function logOut() {
    setLeaving(true);
    await fetch("/api/logout", { method: "POST" }).catch(() => null);
    window.location.assign("/"); // a full load, so nothing of this account stays in memory
  }
  return (
    <header className="app-header">
      <Brand />
      <ClinicDate date={clinicDate} />
      <div className="who"><span>{name}</span><button className="button quiet small" onClick={logOut} disabled={leaving}>{leaving ? "Logging out..." : "Log out"}</button></div>
    </header>
  );
}
