import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Seed script — loads the three demo events into Postgres.
 *
 * Run with:  npm run db:seed
 *
 * `import "dotenv/config"` loads the project's `.env` (DATABASE_URL, etc.)
 * into `process.env` before the PrismaClient is used. The Prisma client,
 * unlike the Prisma CLI, does not load `.env` automatically, so we do it here.
 *
 * It is IDEMPOTENT: it upserts by `id`, so running it multiple times updates
 * the same rows instead of erroring on duplicates. This is safe to re-run
 * after `prisma migrate dev` (which also auto-runs the seed) and handy for
 * resetting demo data during development.
 */
const prisma = new PrismaClient();

const events = [
  {
    id: 1,
    title: "Neon Nights: Synthwave Live",
    description: "A high-energy synthwave performance with live visuals.",
    venue: "The Warehouse",
    city: "Austin, TX",
    date: new Date("2026-09-18T20:00:00Z"),
    capacity: 500,
    ticketsAvailable: 120,
    price: 45,
    currency: "USD",
    status: "on_sale",
    // Owned by the demo organizer (id 2) — visible in
    // GET /organizer/reports/events. Event 3 stays unowned on purpose, to
    // demonstrate that scoping actually filters.
    organizerId: 2,
  },
  {
    id: 2,
    title: "Jazz in the Garden",
    description: "An evening of classic jazz under the stars.",
    venue: "City Park Pavilion",
    city: "Portland, OR",
    date: new Date("2026-10-02T19:00:00Z"),
    capacity: 200,
    ticketsAvailable: 0,
    price: 30,
    currency: "USD",
    status: "sold_out",
    organizerId: 2,
  },
  {
    id: 3,
    title: "Founders & Future: Tech Talks",
    description: "Startup founders share what actually works in 2026.",
    venue: "Innovation Hall",
    city: "San Francisco, CA",
    date: new Date("2026-11-11T18:30:00Z"),
    capacity: 1000,
    ticketsAvailable: 640,
    price: 0,
    currency: "USD",
    status: "scheduled",
    organizerId: null,
  },
];

// Demo accounts (Step 5) — one per role, so the RBAC endpoints can be tried
// by hand right away. Simple, documented passwords: this is dev-only data.
const users = [
  {
    id: 1,
    email: "attendee@ticketforge.dev",
    password: "attendee123",
    name: "Ada Attendee",
    role: "ATTENDEE",
  },
  {
    id: 2,
    email: "organizer@ticketforge.dev",
    password: "organizer123",
    name: "Olive Organizer",
    role: "ORGANIZER",
  },
  {
    id: 3,
    email: "admin@ticketforge.dev",
    password: "admin123",
    name: "Alex Admin",
    role: "ADMIN",
  },
];

async function main() {
  // Users MUST be seeded before events: events 1-2 reference the organizer
  // (organizerId → users.id), and the foreign key is enforced at insert time.
  for (const user of users) {
    const { id, email, password, name, role } = user;
    // bcrypt hash computed at seed time so the plaintext never reaches the DB.
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.upsert({
      where: { id },
      update: { name, role, passwordHash },
      create: { id, email, name, role, passwordHash },
    });
  }
  for (const event of events) {
    await prisma.event.upsert({
      where: { id: event.id },
      update: event,
      create: event,
    });
  }
  const count = await prisma.event.count();
  const userCount = await prisma.user.count();
  console.log(
    `✅ Seeded ${events.length} events (${count} total), ${users.length} users (${userCount} total).`,
  );
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
