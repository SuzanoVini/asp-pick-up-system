-- Days a school always finishes at a different time, such as {"Wed": "14:00"}.
ALTER TABLE asp_schools
  ADD COLUMN weekday_dismissal_times jsonb NOT NULL DEFAULT '{}'
    CHECK (jsonb_typeof(weekday_dismissal_times) = 'object');
