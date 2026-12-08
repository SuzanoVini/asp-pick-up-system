export interface CalendarRuleRecord {
  id: string;
  rule_type: string;
  target_type: string;
  target_student_id: string | null;
  target_school_id: string | null;
  target_name: string | null;
  start_date: string;
  end_date: string;
  days_of_week: string[] | null;
  switch_from_to: string | null;
  description: string | null;
  start_week: string | null;
  early_dismissal_time: string | null;
  is_active: boolean;
}
