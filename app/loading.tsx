import { Checking } from "@/components/parts.tsx";

export default function Loading() {
  return <main className="full-message" role="status"><Checking large /><p>Opening the clinic...</p></main>;
}
