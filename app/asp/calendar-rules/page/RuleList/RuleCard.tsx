import { Pencil, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import type { CalendarRuleRecord } from '@/asp/_types/calendar-rule';
import { RuleStatusIndicator } from '../RuleStatusIndicator';

interface RuleCardProps {
  rule: CalendarRuleRecord;
  typeName: string;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function describeSchedule(rule: CalendarRuleRecord): string {
  return [
    `${rule.start_date} to ${rule.end_date}`,
    rule.days_of_week?.join(', '),
    rule.switch_from_to,
    rule.start_week && `Start week: ${rule.start_week}`,
    rule.early_dismissal_time && `ED time: ${rule.early_dismissal_time}`,
  ]
    .filter(Boolean)
    .join(' -- ');
}

function RuleDetails({ rule, typeName }: Pick<RuleCardProps, 'rule' | 'typeName'>) {
  const forEveryone = rule.target_type === 'all';
  return (
    <div className="flex-1">
      <div className="flex items-center gap-2">
        <span className="font-medium text-gray-900">{typeName}</span>
        <RuleStatusIndicator
          startDate={rule.start_date}
          endDate={rule.end_date}
          isActive={rule.is_active}
        />
      </div>
      <div className="mt-1 text-sm text-gray-600">
        <span className="font-medium">Target:</span>{' '}
        {forEveryone ? 'All schools' : (rule.target_name ?? '-')}
        {!forEveryone && <span className="text-gray-400"> ({rule.target_type})</span>}
      </div>
      <div className="mt-1 text-sm text-gray-500">{describeSchedule(rule)}</div>
      {rule.description && <p className="mt-1 text-sm text-gray-400">{rule.description}</p>}
    </div>
  );
}

export function RuleCard({ rule, typeName, onToggle, onEdit, onDelete }: RuleCardProps) {
  const toggleLabel = rule.is_active ? 'Deactivate' : 'Activate';
  return (
    <div
      className={`rounded-lg border border-gray-200 p-4 ${
        rule.is_active ? 'bg-white' : 'bg-gray-50 opacity-60'
      }`}
    >
      <div className="flex items-start justify-between">
        <RuleDetails rule={rule} typeName={typeName} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggle}
            className="rounded p-1 text-gray-400 hover:text-gray-600"
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            {rule.is_active ? (
              <ToggleRight size={20} className="text-green-600" />
            ) : (
              <ToggleLeft size={20} />
            )}
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="rounded p-1 text-gray-400 hover:text-gray-600"
            aria-label="Edit"
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded p-1 text-gray-400 hover:text-red-600"
            aria-label="Delete"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
