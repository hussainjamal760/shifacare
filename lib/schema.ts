import type { Queryable } from "./db.ts";
import { hashPassword } from "./password.ts";

const TABLES = [
  `CREATE TABLE IF NOT EXISTS doctors (
     id int PRIMARY KEY, name text NOT NULL, short_name text NOT NULL, speciality text NOT NULL,
     days int[] NOT NULL, opens text NOT NULL, closes text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
     id int PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
     role text NOT NULL CHECK (role IN ('patient','reception','doctor')),
     password_hash text NOT NULL, doctor_id int REFERENCES doctors(id))`,
  `CREATE TABLE IF NOT EXISTS appointments (
     id serial PRIMARY KEY,
     doctor_id int NOT NULL REFERENCES doctors(id),
     patient_id int NOT NULL REFERENCES users(id),
     starts_at timestamp NOT NULL,
     status text NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED','CANCELLED')),
     reason text,
     created_at timestamptz NOT NULL DEFAULT now())`,
  // The rule that makes double booking impossible, even for two confirmations in the same instant.
  `CREATE UNIQUE INDEX IF NOT EXISTS one_booking_per_slot ON appointments (doctor_id, starts_at) WHERE status = 'BOOKED'`,
  `CREATE TABLE IF NOT EXISTS proposals (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     patient_id int NOT NULL REFERENCES users(id),
     kind text NOT NULL CHECK (kind IN ('BOOK','RESCHEDULE','CANCEL')),
     appointment_id int REFERENCES appointments(id),
     doctor_id int NOT NULL REFERENCES doctors(id),
     old_start timestamp, new_start timestamp, reason text,
     status text NOT NULL DEFAULT 'PENDING',
     created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_open_proposal ON proposals (patient_id) WHERE status = 'PENDING'`,
  `CREATE TABLE IF NOT EXISTS change_log (
     id serial PRIMARY KEY, appointment_id int NOT NULL REFERENCES appointments(id),
     action text NOT NULL, old_start timestamp, new_start timestamp,
     changed_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  // Patients waiting for a taken slot to open. Several people may wait for the same one.
  `CREATE TABLE IF NOT EXISTS waitlist (
     id serial PRIMARY KEY, patient_id int NOT NULL REFERENCES users(id),
     doctor_id int NOT NULL REFERENCES doctors(id), starts_at timestamp NOT NULL,
     appointment_id int REFERENCES appointments(id),
     status text NOT NULL DEFAULT 'WAITING', created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_wait_per_slot ON waitlist (patient_id, doctor_id, starts_at) WHERE status = 'WAITING'`,
  `CREATE TABLE IF NOT EXISTS messages (
     id serial PRIMARY KEY, patient_id int NOT NULL REFERENCES users(id),
     sender text NOT NULL, body text NOT NULL, card jsonb, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS chat_context (
     patient_id int PRIMARY KEY REFERENCES users(id), data jsonb NOT NULL)`,
];

export async function createSchema(q: Queryable) {
  for (const sql of TABLES) await q.query(sql);
}

const DOCTORS = [
  [1, "Dr. Nadia Rehman", "Dr. Nadia", "General Physician", [1, 2, 3, 4, 5], "10:00", "13:00"],
  [2, "Dr. Kashif Mir", "Dr. Kashif", "Dentist", [1, 3, 5], "15:00", "18:00"],
  [3, "Dr. Amna Farooq", "Dr. Amna", "Paediatrician", [2, 4], "11:00", "14:00"],
];

const USERS = [
  [1, "reception@shifacare.example", "Reception", "reception", null],
  [2, "bilal@shifacare.example", "Bilal Hassan", "patient", null],
  [3, "usama@shifacare.example", "Usama Tariq", "patient", null],
  [4, "rabia@shifacare.example", "Rabia Anwar", "patient", null],
  [5, "hira@shifacare.example", "Hira Siddiqui", "patient", null],
  [6, "nadia@shifacare.example", "Dr. Nadia Rehman", "doctor", 1],
  [7, "kashif@shifacare.example", "Dr. Kashif Mir", "doctor", 2],
  [8, "amna@shifacare.example", "Dr. Amna Farooq", "doctor", 3],
];

// Published in the challenge pack; these are demo accounts with fictional data.
const DEMO_PASSWORD = "Demo123!";

export async function seedUsersAndDoctors(q: Queryable) {
  for (const d of DOCTORS)
    await q.query("INSERT INTO doctors (id,name,short_name,speciality,days,opens,closes) VALUES ($1,$2,$3,$4,$5,$6,$7)", d);
  const hash = hashPassword(DEMO_PASSWORD);
  for (const [id, email, name, role, doctorId] of USERS)
    await q.query("INSERT INTO users (id,email,name,role,password_hash,doctor_id) VALUES ($1,$2,$3,$4,$5,$6)", [id, email, name, role, hash, doctorId]);
}

export async function seedAppointments(q: Queryable) {
  await q.query(`INSERT INTO appointments (doctor_id, patient_id, starts_at, reason) VALUES
    (1, 2, '2026-12-17 11:00', NULL),
    (2, 3, '2026-12-16 16:00', NULL),
    (3, 4, '2026-12-17 11:00', 'For her child')`);
}

/** "Reset demo data": clears every appointment and chat, then restores the three seeded visits. */
export async function resetDemo(q: Queryable) {
  await q.query("TRUNCATE messages, chat_context, waitlist, change_log, proposals, appointments RESTART IDENTITY");
  await seedAppointments(q);
}
