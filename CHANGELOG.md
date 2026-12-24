# Changelog

All notable user-visible changes to After-School Pick-Up System. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry ends with its issue number.

## [Unreleased]

### Added

- Waitlist "By school" view: a seating plan on each weekday's latest route using real drive times, new schools started once enough children fit, and a button to look up missing drive times (#3)

- The gym app asks what a cancellation meant only for children in the program (#35)
- The same child, parent, school, vehicle, staff member, waitlist entry or rule can't be saved twice, and the form says why (#33)
- Enrolling a child adds their sign-up in the gym app, never twice: not for a renewal, not when it is already there, and one typed there later replaces it (#31)
- Year Opening: one list of what is still open before a school year's first pickup (answers, paperwork, school times, days off, first week, vans, drivers, promises), with children going home by van each day (#25)
- Choose the week a new year's first routes are copied from, its class time, and which schools to keep or stop going to (#25)
- Vans can have a first day, a last day, or other seats from a date; each day uses its own (#25)
- A child whose family never answered can be marked as coming and seated in one click from the dashboard or the route board (#25)
- The dashboard says when to start next year, how many answers are in, and what is left before opening (#25)
- A waitlist for each school year: next year's families are measured against the seats held for it, with what would make room (a last day, a family not renewing) and whose seat would be enough (#23)
- Offers for some of the days, worked out again when saved so two offers can't take one seat (#23)
- Accept an enrolled child's request in place of the seat they have, and see at the top which promises no longer fit (#23)
- Families still waiting when a school year ends move on to the next list, marked "Still interested?" (#23)
- Renewals: start next year with everyone enrolled to the end of this one, then record coming, coming with changes, or not coming; overdue answers, emails to copy, paperwork, and school times and schedules to confirm (#21)
- Extra days or another school wait as a request while the child keeps their seat (#21)
- "Leaving" sets a child's last day here and adds the cancellation in the gym app, in one step (#21)
- A gym cancellation dated at the end of the school year counts as finishing the program, not leaving the gym (#21)
- School years: Students, Enrollments and Schools can show another year, so September can be planned while today's routes stay as they are; past years can only be read (#19)
- An enrollment change can start on a date, so the days before it keep the old school, days and times (#19)
- Schools can have other pickup times next year, marked "not confirmed yet" until they are checked (#19)
- A child added again with the same name and birth date keeps their record and gets a new enrollment (#19)
- A child who cancels at the gym leaves the routes when Zen Planner drops them, so an undone cancellation costs no pick-up (#15)
- "From the gym app" on the dashboard: who is leaving or staying, children not linked to a member, sign-ups not added yet (#15)
- Children move to and from Former Students by themselves, following their enrollment dates (#15)
- One overall waitlist position by route fit, with the reasons shown for each family: van and trip, extra driving, arrival against the limit, seats left (#9)
- Move a family to any waitlist position by hand, and back to automatic (#9)
- "Check a school": see whether a new lead fits and where they would stand, without saving anything (#9)
- A daily limit on Google Maps requests, with today's use shown on the waitlist (#9)

### Changed

- No routes are made between two school years, and a child whose school changed is left to seat instead of getting the old seat back (#25)
- The program's start and end dates are now each school year's own, on the Students page's settings (#19)
- The waitlist shows the position, the route fit and the date added in separate columns (#9)
- The waitlist is measured against the routes that run now: everyone enrolled for a weekday keeps their seat even when they were away on that date, and families are tried in the seats that are really empty (#11)
- Vans that already go out are filled first; a van that stays at the gym is a separate, lower fit, "Needs an extra van" (#11)
- Seats are given out so that as many children as possible can sign up, and a family that fits but loses the seat to families ahead is told so (#11)
- "Not served yet" means no enrolled child from the school has been put on a route, and clears once one is; children already enrolled count towards the minimum to start (#11)
- A school typed by hand is matched to the listed school when only one can be meant (#11)
- The waitlist says how many families need a school picked or a dismissal time before they can be measured (#11)
- Schools, vehicles, rule types and audit filters are listed alphabetically (#11)

### Fixed

- A child who turns up without an answer gets a seat in the van they used to ride, even when it has nobody yet; new sheets say "No answer yet" instead of "No longer in the program" (#27)
- A waitlist offer is no longer listed as "no longer fits" only because a drive time is missing (#25)
- An empty or future route sheet is no longer taken for a weekday's current route when seating the waitlist (#11)
- A route already later than the limit can take a child who makes it no later (#11)
- A new school typed again on the waitlist is added to the one already known instead of creating a copy (#5)
- The waitlist's drive-time lookup no longer asks for schools that aren't on the map; typing such a school again with a corrected address places it (#7)

### Removed

- The status field on a child's form; it now follows their enrollments (#15)
