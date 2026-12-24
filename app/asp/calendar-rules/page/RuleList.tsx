'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { deleteCalendarRuleAction, toggleRuleActiveAction } from '@/asp/_actions/calendar-rules';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { PaginationBar, usePage } from '@/asp/_components/ui/PaginationBar';
import type { RuleType } from '@/asp/_lib/engine/types';
import type { CalendarRuleRecord } from '@/asp/_types/calendar-rule';
import { RuleForm } from './RuleForm';
import { type RuleTypeNames, ruleTypeName } from './RuleForm/rule-values';
import { RuleCard } from './RuleList/RuleCard';

const FILTERS = {
  current: (rule: CalendarRuleRecord, endedBefore: string) => rule.end_date >= endedBefore,
  active: (rule: CalendarRuleRecord, endedBefore: string) =>
    rule.is_active && rule.end_date >= endedBefore,
  inactive: (rule: CalendarRuleRecord) => !rule.is_active,
  ended: (rule: CalendarRuleRecord, endedBefore: string) => rule.end_date < endedBefore,
};
type Filter = keyof typeof FILTERS;
const FILTER_NAMES = Object.keys(FILTERS) as Filter[];

interface RuleListProps {
  /** Rules that ended before this date move to Ended. */
  endedBefore: string;
  offeredTypes: RuleType[];
  typeNames: RuleTypeNames;
  rules: CalendarRuleRecord[];
  schools: { id: string; name: string }[];
  students: { id: string; name: string }[];
}

export function RuleList(props: RuleListProps) {
  const { rules, schools, students, offeredTypes, typeNames, endedBefore } = props;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CalendarRuleRecord | null>(null);
  const [deleting, setDeleting] = useState<CalendarRuleRecord | null>(null);
  const [filter, setFilter] = useState<Filter>('current');
  const [refused, setRefused] = useState<string | null>(null);
  const filtered = rules.filter((rule) => FILTERS[filter](rule, endedBefore));
  const { rows, bar } = usePage(filtered);

  const handleToggle = async (rule: CalendarRuleRecord) => {
    const result = await toggleRuleActiveAction(rule.id, !rule.is_active);
    setRefused('error' in result ? (result.error._form?.[0] ?? null) : null);
  };

  const handleDelete = async () => {
    if (!deleting) {
      return;
    }
    await deleteCalendarRuleAction(deleting.id);
    setDeleting(null);
  };

  if (showForm) {
    return (
      <RuleForm
        rule={editing ?? undefined}
        offeredTypes={offeredTypes}
        typeNames={typeNames}
        schools={schools}
        students={students}
        onClose={() => {
          setShowForm(false);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex gap-2">
          <FilterTabs
            options={FILTER_NAMES}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              bar.onPage(1);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} />
          Add Rule
        </button>
      </div>

      {refused && (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {refused}
        </p>
      )}
      <div className="space-y-3">
        {filtered.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-500">No rules found.</p>
        )}
        {rows.map((rule) => (
          <RuleCard
            key={rule.id}
            rule={rule}
            typeName={ruleTypeName(rule.rule_type, typeNames)}
            onToggle={() => void handleToggle(rule)}
            onEdit={() => {
              setEditing(rule);
              setShowForm(true);
            }}
            onDelete={() => setDeleting(rule)}
          />
        ))}
      </div>
      <PaginationBar {...bar} />

      <ConfirmDialog
        open={!!deleting}
        title="Delete Rule"
        message={`Are you sure you want to delete this ${deleting?.rule_type} rule? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
