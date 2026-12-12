import { z } from 'zod';

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z.string().trim().email().max(500).nullable().optional(),
  is_primary: z.boolean(),
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createGuardianSchema = fields.extend({
  student_id: z.guid('Select a student'),
  is_primary: fields.shape.is_primary.default(true),
});

export const updateGuardianSchema = fields.partial();
