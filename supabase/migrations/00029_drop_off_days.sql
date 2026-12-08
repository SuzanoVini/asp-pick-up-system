-- Drop-off only is set per weekday. These are the contract days with no school pickup.
ALTER TABLE asp_enrollments ADD COLUMN drop_off_days text[] NOT NULL DEFAULT '{}';

-- Until now one switch on the child covered every day. contract_days is unchanged.
UPDATE asp_enrollments enrollment SET drop_off_days = enrollment.contract_days
FROM asp_students student
WHERE student.id = enrollment.student_id AND student.drop_off_only;

-- Removing a day from the contract also removes it here.
CREATE FUNCTION public.asp_trim_drop_off_days()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.drop_off_days := ARRAY(
    SELECT day FROM unnest(NEW.contract_days) AS day WHERE day = ANY (NEW.drop_off_days)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER asp_trim_drop_off_days
  BEFORE INSERT OR UPDATE ON asp_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.asp_trim_drop_off_days();

ALTER TABLE asp_enrollments ADD CONSTRAINT asp_enrollments_drop_off_days_in_contract
  CHECK (drop_off_days <@ contract_days);

-- Separate from the above: a child collected from school who is also driven home.
ALTER TABLE asp_students ADD COLUMN uses_home_drop_off boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN asp_students.drop_off_only IS
  'Replaced by asp_enrollments.drop_off_days. Kept for its history; the app no longer reads it.';
