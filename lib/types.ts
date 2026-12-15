export type Role = "patient" | "reception" | "doctor";
export type Kind = "BOOK" | "RESCHEDULE" | "CANCEL";
export type Lang = "en" | "ur";

export type User = { id: number; email: string; name: string; role: Role; doctorId: number | null };

export type Doctor = {
  id: number; name: string; shortName: string; speciality: string;
  days: number[]; opens: string; closes: string;
};

export type Appointment = {
  id: number; doctorId: number; patientId: number; start: string;
  status: "BOOKED" | "CANCELLED"; reason: string | null;
};

export type Change = {
  id: number; appointmentId: number; action: Kind; oldStart: string | null; newStart: string | null;
  by: string; at: string;
};

export type ProposalStatus = "PENDING" | "CONFIRMED" | "DECLINED" | "REPLACED" | "FAILED";
export type Proposal = {
  id: string; patientId: number; kind: Kind; appointmentId: number | null; doctorId: number;
  oldStart: string | null; newStart: string | null; reason: string | null; status: ProposalStatus;
};

/** What the chat needs to remember to make sense of "11:30 is fine". */
export type ChatContext = {
  action: "book" | "reschedule" | "cancel" | null;
  doctorId: number | null; appointmentId: number | null;
  date: string | null; time: string | null; offers: string[]; lang: Lang;
};

export type Chip = { label: string; send: string; slot?: string; visit?: number; doctor?: number; watch?: string };

/** One rule the clinic's software checked, in the order it was checked. */
export type Check = { text: string; ok: boolean };
export type Card = {
  proposal?: Proposal; chips?: Chip[]; tone?: "success" | "emergency" | "error" | "blocked"; retry?: string;
  /** True when the backup reader answered because no AI model did. */
  simple?: boolean;
  checks?: Check[];
};
export type ChatMessage = { id: number; from: "patient" | "assistant"; text: string; card: Card | null };

export type PatientState = {
  user: User; clinicDate: string; doctors: Doctor[]; appointments: Appointment[]; messages: ChatMessage[];
  /** Slots this patient asked to hear about. */
  watching: { doctorId: number; start: string }[];
};
