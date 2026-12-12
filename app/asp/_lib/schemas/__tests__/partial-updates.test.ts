import { updateGuardianSchema } from '../guardian';
import { updateSchoolSchema } from '../school';
import { updateStaffSchema } from '../staff';
import { updateStudentSchema } from '../student';
import { updateVehicleSchema } from '../vehicle';
import { updateWaitlistSchema } from '../waitlist';

// A default here would overwrite a saved value the form never sent.
it.each([
  ['guardian', updateGuardianSchema],
  ['school', updateSchoolSchema],
  ['staff', updateStaffSchema],
  ['student', updateStudentSchema],
  ['vehicle', updateVehicleSchema],
  ['waitlist', updateWaitlistSchema],
])('a %s update contains only what was sent', (_label, schema) => {
  expect(schema.parse({})).toEqual({});
});
