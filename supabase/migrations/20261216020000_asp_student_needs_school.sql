-- Every child goes to a school: a child without one cannot be picked up, so the app never allows it.
-- (A school with children cannot be deleted: its link to them has no ON DELETE action.)
ALTER TABLE public.asp_students ALTER COLUMN school_id SET NOT NULL;
