ALTER TABLE asp_calendar_rules DROP CONSTRAINT asp_calendar_rules_rule_type_check;
ALTER TABLE asp_calendar_rules ADD CONSTRAINT asp_calendar_rules_rule_type_check
  CHECK (rule_type IN (
    'District-Wide Break', 'District Pro-D Day', 'School-Specific Holiday', 'School Pro-D Day',
    'Early Dismissal', 'Student Temporary Absence', 'Student Recurring Schedule',
    'Attends Every Other Week', 'Temporary Day Switch', 'Extra Pickup Day'
  ));
