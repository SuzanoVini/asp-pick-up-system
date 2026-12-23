-- Joins the pick-up section to the gym app: a gym cancellation sets a child's last day, an undone
-- one gives the enrollment back, and a child whose last day has passed becomes a former student.
--
-- A child is never left at school because of paperwork. A cancellation takes a child off the
-- routes only after the last day, never on the day it arrives, and while Zen Planner still lists
-- them as a student and nobody has said what happened, they stay on.

-- One row per cancellation that touched an enrollment.
CREATE TABLE public.asp_gym_exits (
  cancellation_id uuid PRIMARY KEY,
  student_id uuid NOT NULL REFERENCES public.asp_students(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.asp_enrollments(id) ON DELETE CASCADE,
  cancelled_for date,        -- the gym's date, to notice when it is corrected
  last_day date NOT NULL,
  -- Zen Planner sends no word when a cancellation is undone, so the cancellation alone never takes
  -- a child off the routes; Zen Planner dropping them does.
  -- leaving: cancelled, last day still ahead. unsure: past it, not dropped, so still on the routes.
  -- ended: dropped, or only the program was cancelled; the last day is set. returned: undone, or it
  -- was another membership. owner: the owner has since chosen the last day by hand, and that stands.
  state text NOT NULL CHECK (state IN ('leaving', 'unsure', 'ended', 'returned', 'owner')),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX asp_gym_exits_student_idx ON public.asp_gym_exits (student_id);
CREATE INDEX asp_gym_exits_enrollment_idx ON public.asp_gym_exits (enrollment_id);

-- The last day the family had before any cancellation. The day in force is always worked out from
-- this and every exit that stands, so exits can come, go and change in any order.
CREATE TABLE public.asp_gym_ends (
  enrollment_id uuid PRIMARY KEY REFERENCES public.asp_enrollments(id) ON DELETE CASCADE,
  own_end date,
  written_end date           -- what the link last put on the enrollment
);

ALTER TABLE public.asp_gym_exits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asp_gym_ends ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_read_gym_exits" ON public.asp_gym_exits FOR SELECT USING (public.is_owner());
CREATE POLICY "owner_read_gym_ends" ON public.asp_gym_ends FOR SELECT USING (public.is_owner());
REVOKE ALL ON TABLE public.asp_gym_exits, public.asp_gym_ends FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.asp_gym_exits, public.asp_gym_ends TO authenticated;
GRANT ALL ON TABLE public.asp_gym_exits, public.asp_gym_ends TO service_role;

-- A child and a gym member are the same person when both name and birth date match.
CREATE FUNCTION public.asp_link_members() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  UPDATE asp_students student SET member_id = member.id
  FROM members member LEFT JOIN zenplanner_people person ON person.person_id = member.zp_person_id
  WHERE student.member_id IS NULL AND student.date_of_birth IS NOT NULL
    AND member.name_normalized = student.name_normalized
    AND student.date_of_birth = COALESCE(person.birth_date,
      CASE WHEN member.birth_date ~ '^\d{1,2}-[A-Za-z]{3}-\d{4}$' THEN member.birth_date::date END)
    AND NOT EXISTS (SELECT 1 FROM asp_students other WHERE other.member_id = member.id);
$$;

-- Brings enrollments in line with the gym's cancellations. Safe to run at any time; the triggers
-- below run it whenever the gym or Zen Planner changes something. Returns how many changed.
CREATE FUNCTION public.asp_apply_gym_exits() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := asp_today();
  v_changed integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_apply_gym_exits'));
  PERFORM asp_link_members();

  -- 1. An end date that isn't the one written here was set by the owner, who has decided.
  WITH edited AS (
    UPDATE asp_gym_ends ends SET own_end = enrollment.end_date, written_end = enrollment.end_date
    FROM asp_enrollments enrollment
    WHERE enrollment.id = ends.enrollment_id
      AND enrollment.end_date IS DISTINCT FROM ends.written_end
    RETURNING ends.enrollment_id
  )
  UPDATE asp_gym_exits exit SET state = 'owner', changed_at = now()
  FROM edited WHERE exit.enrollment_id = edited.enrollment_id AND exit.state <> 'returned';

  -- 2. New cancellations of a linked child's enrollment that was running on the last day.
  INSERT INTO asp_gym_exits (cancellation_id, student_id, enrollment_id, last_day, state)
  SELECT cancellation.id, student.id, enrollment.id, v_today, 'returned'
  FROM cancellations cancellation
  JOIN members member ON member.zp_person_id = cancellation.zp_person_id
    OR (cancellation.zp_person_id IS NULL AND member.name_normalized = cancellation.name_normalized)
  JOIN asp_students student ON student.member_id = member.id
  JOIN asp_enrollments enrollment ON enrollment.student_id = student.id
    AND enrollment.status = 'active' AND enrollment.start_date <= cancellation.date
  LEFT JOIN asp_gym_ends ends ON ends.enrollment_id = enrollment.id
  -- By name alone only while it is recent; a known person's can be imported late.
  WHERE (cancellation.date > v_today - 60 OR cancellation.zp_person_id IS NOT NULL)
    AND cancellation.undone_on IS NULL
    AND COALESCE(cancellation.kind, 'left') IN ('left', 'asp_ended')
    AND COALESCE(CASE WHEN ends.enrollment_id IS NULL THEN enrollment.end_date ELSE ends.own_end END,
      'infinity') > cancellation.date
  ON CONFLICT (cancellation_id) DO NOTHING;
  INSERT INTO asp_gym_ends (enrollment_id, own_end, written_end)
  SELECT id, end_date, end_date FROM asp_enrollments
  WHERE id IN (SELECT enrollment_id FROM asp_gym_exits)
  ON CONFLICT DO NOTHING;

  -- 3. Where every cancellation stands now. Never off today's route on the day the news arrives:
  -- the child may already be at school waiting. Zen Planner normally drops people the morning after
  -- a last day that was known before, and that is not news.
  UPDATE asp_gym_exits exit
  SET state = wanted.state, cancelled_for = wanted.date, changed_at = now(),
    last_day = CASE WHEN wanted.state = 'ended'
        AND (exit.state <> 'ended' OR wanted.date IS DISTINCT FROM exit.cancelled_for)
      THEN CASE WHEN wanted.date = v_today - 1 AND wanted.known_on <= wanted.date THEN wanted.date
        ELSE GREATEST(wanted.date, v_today) END
      ELSE exit.last_day END
  FROM (
    SELECT known.cancellation_id, cancellation.date,
      (cancellation.created_at AT TIME ZONE 'America/Vancouver')::date AS known_on, CASE
      WHEN cancellation.date IS NULL OR cancellation.undone_on IS NOT NULL
        OR cancellation.kind IN ('regular_ended', 'plan_change') THEN 'returned'
      WHEN cancellation.kind = 'asp_ended' THEN 'ended'
      -- Dropped, and not back before this enrollment began.
      WHEN person.status <> 'STUDENT' AND COALESCE(
        (person.left_at AT TIME ZONE 'America/Vancouver')::date >= enrollment.start_date, true) THEN 'ended'
      -- Dropped, then a student again over a week later: a new start, which needs a new enrollment.
      WHEN person.returned_at > person.left_at + interval '7 days'
        AND (person.left_at AT TIME ZONE 'America/Vancouver')::date >= cancellation.date - 14 THEN 'ended'
      WHEN cancellation.date >= v_today THEN 'leaving'
      ELSE 'unsure' END AS state
    FROM asp_gym_exits known
    LEFT JOIN cancellations cancellation ON cancellation.id = known.cancellation_id
    JOIN asp_enrollments enrollment ON enrollment.id = known.enrollment_id
    LEFT JOIN asp_students student ON student.id = known.student_id
    LEFT JOIN members member ON member.id = student.member_id
    LEFT JOIN zenplanner_people person ON person.person_id = member.zp_person_id
  ) wanted
  WHERE wanted.cancellation_id = exit.cancellation_id AND exit.state <> 'owner'
    AND (exit.state <> wanted.state OR wanted.date IS DISTINCT FROM exit.cancelled_for);
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  -- 4. The earliest last day still standing, or the family's own; never over a later enrollment.
  WITH wanted AS (
    SELECT ends.enrollment_id, LEAST(ends.own_end,
      (SELECT min(last_day) FROM asp_gym_exits exit
       WHERE exit.enrollment_id = ends.enrollment_id AND exit.state = 'ended'),
      (SELECT min(later.start_date) - 1 FROM asp_enrollments later
       WHERE later.student_id = enrollment.student_id AND later.status = 'active'
         AND later.id <> enrollment.id AND later.start_date > enrollment.start_date)) AS last_day
    FROM asp_gym_ends ends JOIN asp_enrollments enrollment ON enrollment.id = ends.enrollment_id
  ), written AS (
    UPDATE asp_gym_ends ends SET written_end = wanted.last_day FROM wanted
    WHERE wanted.enrollment_id = ends.enrollment_id
      AND ends.written_end IS DISTINCT FROM wanted.last_day
    RETURNING ends.enrollment_id, ends.written_end
  )
  UPDATE asp_enrollments enrollment SET end_date = written.written_end
  FROM written WHERE enrollment.id = written.enrollment_id;

  PERFORM asp_refresh_student_status();
  RETURN v_changed;
END;
$$;

-- Current or former follows the enrollments. A child enrolled to the program's last day is not
-- former when it passes: they haven't been asked about the next year yet.
CREATE FUNCTION public.asp_refresh_student_status(p_student_id uuid DEFAULT NULL) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := asp_today();
  v_program_end date := (SELECT (value #>> '{}')::date FROM asp_settings WHERE key = 'program_end');
BEGIN
  UPDATE asp_students student SET status = wanted.status
  FROM (
    SELECT student_id, CASE WHEN bool_or(status <> 'cancelled' AND (end_date IS NULL
        OR end_date >= v_today OR end_date >= v_program_end)) THEN 'active' ELSE 'former' END AS status,
      bool_or(status = 'active') AS confirmed
    FROM asp_enrollments GROUP BY student_id
  ) wanted
  WHERE wanted.student_id = student.id AND student.status <> wanted.status
    -- "Pending" lasts until an enrollment is confirmed.
    AND NOT (student.status = 'pending' AND wanted.status = 'active' AND NOT wanted.confirmed)
    AND (p_student_id IS NULL OR student.id = p_student_id);
END;
$$;

CREATE FUNCTION public.asp_enrollment_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM asp_refresh_student_status(COALESCE(NEW.student_id, OLD.student_id));
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_enrollment_changed
  AFTER INSERT OR DELETE OR UPDATE OF status, end_date, student_id ON public.asp_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.asp_enrollment_changed();

-- The gym's own work must never fail because of the pick-up section, so a problem here is only
-- logged. The next change, or opening the pick-up section, tries again.
CREATE FUNCTION public.asp_gym_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  BEGIN
    PERFORM asp_apply_gym_exits();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'asp_apply_gym_exits failed: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_gym_cancellations AFTER INSERT OR UPDATE OR DELETE ON public.cancellations
  FOR EACH STATEMENT EXECUTE FUNCTION public.asp_gym_changed();
-- Zen Planner sends the same person many times over; only a new status matters here.
CREATE TRIGGER asp_gym_people AFTER UPDATE ON public.zenplanner_people
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.asp_gym_changed();
CREATE TRIGGER asp_gym_new_people AFTER INSERT ON public.zenplanner_people
  FOR EACH ROW WHEN (NEW.status <> 'STUDENT') EXECUTE FUNCTION public.asp_gym_changed();

-- What the owner should see on the pick-up dashboard about the gym side, brought up to date first:
-- a last day can pass without anything new arriving.
CREATE FUNCTION public.asp_gym_notices() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := asp_today();
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_apply_gym_exits();
  RETURN (
  SELECT COALESCE(jsonb_agg(to_jsonb(notice) ORDER BY notice.kind, notice.on_date, notice.name), '[]')
  FROM (
  -- Leaving, from the day it arrives until a week after the last day.
  SELECT exit.state AS kind, student.id AS student_id, student.name AS name,
    CASE exit.state WHEN 'returned' THEN (exit.changed_at AT TIME ZONE 'America/Vancouver')::date
      WHEN 'ended' THEN exit.last_day ELSE exit.cancelled_for END AS on_date
  FROM asp_gym_exits exit JOIN asp_students student ON student.id = exit.student_id
  WHERE CASE exit.state WHEN 'ended' THEN exit.last_day >= v_today - 7
    WHEN 'returned' THEN exit.changed_at > now() - interval '7 days'
    ELSE exit.state IN ('leaving', 'unsure') END
  UNION ALL
  -- Cancelled before the first day: a seat is held for someone who may not come.
  SELECT 'before_start', student.id, student.name, enrollment.start_date
  FROM cancellations cancellation
  JOIN members member ON member.zp_person_id = cancellation.zp_person_id
    OR (cancellation.zp_person_id IS NULL AND member.name_normalized = cancellation.name_normalized)
  JOIN asp_students student ON student.member_id = member.id
  JOIN asp_enrollments enrollment ON enrollment.student_id = student.id
  WHERE cancellation.undone_on IS NULL AND COALESCE(cancellation.kind, 'left') IN ('left', 'asp_ended')
    AND enrollment.status <> 'cancelled' AND enrollment.start_date > cancellation.date
    AND enrollment.start_date > v_today AND enrollment.created_at < cancellation.created_at
  UNION ALL
  -- Dropped in Zen Planner with no cancellation behind it.
  SELECT 'dropped', student.id, student.name, (person.status_since AT TIME ZONE 'America/Vancouver')::date
  FROM asp_students student JOIN members member ON member.id = student.member_id
  JOIN zenplanner_people person ON person.person_id = member.zp_person_id
  WHERE student.status = 'active' AND person.status = 'ALUMNI'
    AND EXISTS (SELECT 1 FROM asp_enrollments enrollment WHERE enrollment.student_id = student.id
      AND enrollment.status = 'active' AND v_today BETWEEN enrollment.start_date AND enrollment.end_date)
    AND NOT EXISTS (SELECT 1 FROM asp_gym_exits exit WHERE exit.student_id = student.id
      AND exit.state IN ('ended', 'owner'))
  UNION ALL
  SELECT 'not_linked', student.id, student.name, NULL::date
  FROM asp_students student WHERE student.status = 'active' AND student.member_id IS NULL
  UNION ALL
  SELECT 'signed_up', NULL::uuid, signup.name::text, signup.membership_date::date
  FROM signups signup
  WHERE signup.membership::text = 'ASP' AND signup.membership_date::date > v_today - 60
    AND NOT EXISTS (SELECT 1 FROM asp_students student
      WHERE student.name_normalized = lower(trim(both from signup.name))
        AND (student.status <> 'former' OR EXISTS (SELECT 1 FROM asp_enrollments enrollment
          WHERE enrollment.student_id = student.id AND enrollment.end_date >= signup.membership_date::date)))
  ) notice);
END;
$$;

REVOKE ALL ON FUNCTION public.asp_link_members() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_apply_gym_exits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_refresh_student_status(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_enrollment_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_gym_changed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_gym_notices() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_apply_gym_exits() TO service_role;
GRANT EXECUTE ON FUNCTION public.asp_gym_notices() TO authenticated, service_role;
