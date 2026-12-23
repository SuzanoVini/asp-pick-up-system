/** A child's standing now, as the database works it out from the enrollments. */
export const CHILD_STATES: Record<string, string> = {
  active: 'Current',
  pending: 'Next year',
  former: 'Former',
};

/** An enrollment's answer. A seat is held for the first two; only the first is on the routes. */
export const ANSWERS: Record<string, string> = {
  active: 'Coming',
  pending: 'No answer yet',
  cancelled: 'Not coming',
};
