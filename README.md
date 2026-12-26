# After-School Pick-Up System

![Next.js](https://img.shields.io/badge/Next.js_15-black?style=flat&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat&logo=supabase&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![CI](https://img.shields.io/badge/CI-lint_·_typecheck_·_tests-2ea44f?style=flat&logo=githubactions&logoColor=white)

Plans the daily school pick-ups for an after-school program: which children are coming today, which van and seat each one gets, who drives, and the route sheet each driver takes along. It also tells the program, on the spot, whether a new family would fit on the vans it already runs.

**Watch the tutorial** (2:43, narrated, with captions): a full day from the week's attendance to the drivers' route sheets, then the waitlist and planning the next school year.

https://github.com/user-attachments/assets/b8a128f3-a36e-4782-96c2-b6799331191a

![A tour: the week's attendance, calendar rules, the daily list by school, the route board and route history](docs/media/tour.gif)

> Everything shown here is fictional: invented children, schools, staff, addresses and licence plates. It comes from [`supabase/seed.sql`](supabase/seed.sql), plus more invented children, routes and drive times made up for the screenshots.

---

## Why it exists

I built this while working as program director at a Brazilian jiu-jitsu gym in Vancouver (Gracie Barra Kitsilano). Its after-school program picks children up from several schools in its own vans. Every day of that ran on a Google Sheet with about 2,400 lines of Apps Script behind it: who attends on which weekdays, which school is closed or lets out early, which child is away this week, and a sheet per weekday where staff typed children into van seats and printed the result for the drivers.

This app is built to replace that sheet. It keeps the sheet's workflow, letters and colours so the switch costs staff nothing, and adds what a spreadsheet can't give: safety checks before routes go out, a saved copy of every route sent, access enforced by the database, and settings the program can change without touching a script.

---

## How it works

Each day flows in one direction:

```
Children & schools ──► Calendar rules ──► Who's coming today ──► Route board ──► Driver PDFs
 (contracted weekdays)   (closures, absences,   (one status per child)   (seats, drivers,     (one per van,
                          early days, extras)                              safety checks)       versioned)
```

Attendance is never typed in day by day. It's calculated from each child's contract and the rules that apply, so changing a rule changes every day it touches, and a status set by hand always wins over the rules.

### The week at a glance

The dashboard shows the week's attendance for every child in the sheet's letters and colours: **P** present, **A** absent, **N** non-attending day, **E** extra pick-up, **ED** early dismissal, **D** drop-off only. The Rules column explains each letter in plain words, the table sorts by child or by school, and the Absent button marks a child absent for a day or more.

![Dashboard with the week's attendance grid](docs/media/dashboard.png)

### Calendar rules

Ten rule types cover what the sheet handled by hand: district breaks and Pro-D days, school holidays, early dismissals, a child's absence, recurring and every-other-week schedules, temporary day switches and extra pick-up days. A rule can target everyone, any set of schools, or any set of children. Before saving, **See who this affects** previews exactly which children and days change.

![Adding a school Pro-D day and watching that school's Friday change on the dashboard](docs/media/calendar-rule.gif)

![Calendar rules list with upcoming and active rules](docs/media/calendar-rules.png)

### The daily list

Kids & Schools is the day's pick-up list grouped by school, with each child's pick-up time (early dismissals highlighted), booster seat, address and van. It's the screen staff check against before the vans leave.

![Kids & Schools daily list grouped by school](docs/media/kids-and-schools.png)

### Building the route

Each van does one or more trips a day. Children are seated one at a time (click, drag, or type a name) or a whole school at once, and a new day starts from the same weekday's last route, so most days only need small changes. A trip's driver and helper fill in automatically, and anyone can be picked by hand.

The **Export Readiness** panel checks the plan before it goes out. Export is refused while a child is left unseated, seated twice or seated on a day they shouldn't be on the trip, while a van has no driver or a driver who isn't working, or while a van is over capacity; the owner can still export by typing a reason, which is saved. Booster seats, school addresses, birth dates and helpers are warnings, and each can be made blocking in the tab's settings.

![Seating four schools into three vans, adding drivers, and exporting once every check passes](docs/media/route-building.gif)

![The finished route board with every check passing](docs/media/route-board.png)

### The waitlist: who fits the vans that already run

Every new family raises the same question: can we pick this child up? Answering it by hand means going through each weekday's routes, the free seats, booster seats, dismissal times and driving distances, then judging whether everyone would still be back before class. It was slow and imprecise, and in the back-to-school rush, July to September, a reply could take a day or two. By then some families had signed up somewhere else.

**Check a school** answers while the family is still on the phone: which days fit, on which van, when it would be back, and where the family would stand in line. Nothing is saved until they decide.

![Checking a school for a new family: the days that fit, the van, the arrival time and the place in line](docs/media/waitlist-check.gif)

The waitlist does the same for everyone on it, and puts the families who fit best first:

- **Real routes, real seats.** Each weekday starts from its current route with every enrolled child in a seat, including those who were away that day. Only what is left counts as empty.
- **Every stop is timed.** Each possible place for a stop is tried against Google Maps drive times, dismissal times, loading time, the longest a child may wait at school and the time to be ready for class. A van's second trip only leaves once the first is back.
- **As many children as possible.** Seats are given out to sign up the most children, on vans that already go out before sending another one. A new school starts once enough children from it fit.
- **Reasons, not just a ranking.** Each position shows the van, the extra time, the arrival against the limit and the seats left. The owner can move any family by hand; a move never overfills a van or breaks a time limit.

![The waitlist in order of route fit](docs/media/waitlist.png)

![One family's position explained, day by day](docs/media/waitlist-fit.png)

Drive times are saved and looked up only when the owner asks, within a daily limit, so it all runs on Google's free key.

### Next school year, without touching today

Planning for September starts in spring, while this year's vans are still running. The owner starts next year with one button: every child keeps the same school and days, with the seat held until the family answers. Days, schools, pickup times and vans can then change for next year alone, because every day is read as it stands on that date.

![Renewals for next year: who has answered, who hasn't, and what still has to be confirmed](docs/media/renewals.png)

- **The waitlist has a year too.** Families asking for September are measured against the seats held for September. When one doesn't fit, it says what would make room: a child whose last day is known, or a family that hasn't answered.
- **An offer is worked out again when it is saved,** so two offers can't take the same seat, and one that no longer fits is named at the top.
- **One page lists what is still open** before the first pickup: answers, paperwork, school times, days off, vans, drivers, and the week the first routes are copied from.
- **Someone always turns up unannounced.** The day's board names the children whose families never answered; one click records the answer and seats the child.

![Year Opening: what is done and what is still open before the first pickup](docs/media/year-opening.png)

### In step with the gym

The program shares its database with the gym's own management app. When a member cancels there, the dashboard says who is leaving and when, but the child stays on the routes until the membership system actually drops them. That system sends no word when a cancellation is undone, so waiting for the drop is what keeps an undone one from costing a child a pick-up. Children who leave move to Former Students by themselves. The other way round, enrolling a child here adds their sign-up in the gym app, unless it is already there.

![The dashboard's notices from the gym app: who is leaving, who signed up, who may be staying](docs/media/gym-link.png)

### Driver PDFs

Export produces one PDF per trip, laid out like the sheet the drivers already knew: seats, booster seats, school, pick-up time (early ones in yellow), address, driver and helper. Several trips download as one ZIP, or download alongside a ready-written WhatsApp message for the drivers' group.

![A driver's route PDF](docs/media/route-pdf.png)

### Route history

Every export is saved as a numbered version, exactly as printed, and any version can be downloaded again later. Route History shows what was planned and sent for any past day.

![Route history for one day](docs/media/route-history.png)

### Security

The app is for the program's owners: staff never sign in and only receive the PDFs. That rule lives in the database, not just the menu. Every table has Row Level Security, logged-out visitors can't read any pick-up table, and every change that touches several rows goes through a Postgres function that checks the caller's role and does the whole change in one transaction. The app never uses the Supabase service role key: every query runs as the signed-in user.

### Settings on every tab

Anything the program might want to change, such as default pick-up times, the age that needs a booster seat, which rule types are offered and what they're called, the dashboard cards or how a new day's route starts, is a setting behind the **Settings** button on that tab, not a constant in the code. Schools, vehicles and staff are ordinary editable records, so a new van or a school's weekly early day needs no developer.

---

## Tech stack

| | |
|---|---|
| **Next.js 15** (App Router) | Server components and server actions; every change goes through a server action |
| **TypeScript** (strict) | Including `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` |
| **Supabase** | PostgreSQL with Row Level Security on every table, Postgres functions for multi-row changes, versioned SQL migrations |
| **Tailwind CSS v4** | No component library; tables, forms and modals are custom |
| **Zod** | Validates every form and server action input |
| **date-fns** | Date handling; the rule engine treats dates as plain calendar dates, so no server time zone can move a day |
| **pdfkit** | The driver route sheets |
| **Jest + PGlite** | Unit tests, plus database tests that run the real migrations in an embedded PostgreSQL |
| **ESLint + Biome** | Zero-warning lint gate with file, function and complexity limits, plus a Husky pre-commit hook |
| **Google Maps** (optional) | Geocoding API v4 for school and route-origin addresses, Routes API for driving distances and the waitlist's drive times |

---

## Project structure

```
app/
├── asp/                    # The whole pick-up app lives under /asp
│   ├── _actions/           # Server actions, one file per area (students, rules, routes, ...)
│   ├── _components/        # Layout, dashboard, settings modal, shared UI (DataTable, Modal, ...)
│   ├── _lib/
│   │   ├── engine/         # Attendance rule engine: pure functions, no database
│   │   ├── routes/         # Route board loading, readiness checks, PDF documents
│   │   ├── schemas/        # Zod schemas shared by forms and actions
│   │   ├── security/       # Role checks
│   │   ├── services/       # Attendance loading, PDF rendering, geocoding
│   │   ├── settings/       # Every setting, its default and its validation
│   │   └── supabase/       # Database queries, one file per table
│   ├── route-management/   # The route board
│   ├── calendar-rules/     # Rules list and form
│   ├── kids-and-schools/   # The daily list
│   ├── waitlist/           # The waitlist; page/plan/ is the seating planner, pure functions
│   └── ...                 # One folder per remaining page
├── login/                  # Sign-in
└── no-access/              # Shown to anyone who isn't an owner

docs/                       # Original requirements and design documents, README media
supabase/
├── migrations/             # Versioned SQL migrations
└── seed.sql                # Fictional demo data
```

Everything lives under `app/asp/` so the same code can also run as one section of a larger app. The pages that only the standalone version needs (sign-in, no access, the root layout) sit outside it.

---

## Run it yourself

### You need

- Node.js 22
- Docker, for a local Supabase database (or a free hosted [Supabase](https://supabase.com) project)
- The Supabase CLI (`npx supabase` works without installing it)

### 1. Install

```bash
git clone https://github.com/SuzanoVini/asp-pick-up-system.git
cd asp-pick-up-system
npm install
cp .env.example .env.local
```

### 2. Create the database

**Locally, with Docker:**

```bash
npx supabase start -x realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit
npx supabase db reset
```

`db reset` builds the database from the migrations and loads the fictional data in `supabase/seed.sql`. `supabase start` prints the local API URL and keys; `npx supabase status` shows them again.

**Or on a hosted Supabase project:**

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push --include-seed
```

### 3. Connect the app

Fill in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321     # or https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon or publishable key>
```

| Variable | Needed | What it does |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Your database |
| `GOOGLE_MAPS_API_KEY` | No | Coordinates for school and route-origin addresses, each trip's driving distance, and the waitlist's drive times. A free [Maps Demo Key](https://developers.google.com/maps/demo-key) works for trying it out |
| `NEXT_PUBLIC_APP_NAME` | No | The name in the header (default: ASP Manager) |
| `NEXT_PUBLIC_DEMO_EMAIL`, `NEXT_PUBLIC_DEMO_PASSWORD` | No | Adds a one-click "Explore the demo" button to the sign-in page. Only for a database holding fictional data |

### 4. Create your owner account

Add a user: in the hosted dashboard under **Authentication → Users → Add user** (tick auto-confirm), or locally with the service role key from `npx supabase status`:

```bash
curl -X POST http://127.0.0.1:54321/auth/v1/admin/users \
  -H "apikey: <service role key>" -H "Authorization: Bearer <service role key>" \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"choose-a-password","email_confirm":true}'
```

Then make that user an owner, in the **SQL Editor** (or `psql` on port 54322 locally):

```sql
insert into public.user_profiles (id, full_name, role)
select id, 'Your Name', 'owner' from auth.users where email = 'you@example.com';
```

### 5. Start it

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000) and sign in. The seed's children attend on school weekdays, so pick a weekday on the dashboard to see them; the seed's winter break (December 21 to January 2) shows nobody, on purpose.

---

## Testing

| Command | What it runs |
|---------|--------------|
| `npm test` | Jest: the rule engine, route logic, waitlist planner, PDF layout, and database tests that apply every migration to an embedded PostgreSQL (PGlite) and check permissions, constraints and the Postgres functions |
| `npm run lint:types` | Type-aware lint |
| `npm run quality` | Lint, Biome, typecheck and tests: the same gate CI runs on every push |

The database tests are why the permission rules can be trusted: against the real migrations, they act as an owner, as staff, as a user without a profile and as a signed-out visitor, and check what each one can read and call.

---

## Documentation

These were written before the build began (June 2026). The app has since moved on, notably the route board, the export flow and the move to owner-only access, so treat them as the original plan rather than a description of today's code.

- [Software Requirements Specification](docs/SRS.md)
- [Software Design Document](docs/SDD.md)
- [Database Schema Reference](docs/database.md)
- [Test Plan](docs/test-plan.md)

---

## What's next

- A tighter phone layout for the Students page filters

---

## License

MIT. See [LICENSE](LICENSE).

---

## About

Built by **Vinicius Suzano**, Computer Information Systems, Vancouver, BC. [GitHub](https://github.com/SuzanoVini)
