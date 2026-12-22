# Changelog

All notable user-visible changes to After-School Pick-Up System. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry ends with its issue number.

## [Unreleased]

### Added

- Waitlist "By school" view: a seating plan on each weekday's latest route using real drive times, new schools started once enough children fit, and a button to look up missing drive times (#3)

- One overall waitlist position by route fit, with the reasons shown for each family: van and trip, extra driving, arrival against the limit, seats left (#9)
- Move a family to any waitlist position by hand, and back to automatic (#9)
- "Check a school": see whether a new lead fits and where they would stand, without saving anything (#9)
- A daily limit on Google Maps requests, with today's use shown on the waitlist (#9)

### Changed

- The waitlist shows the position, the route fit and the date added in separate columns (#9)

### Fixed

- A new school typed again on the waitlist is added to the one already known instead of creating a copy (#5)
- The waitlist's drive-time lookup no longer asks for schools that aren't on the map; typing such a school again with a corrected address places it (#7)

### Removed
