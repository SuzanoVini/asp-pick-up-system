'use client';

import type { DayOfWeek } from '@/asp/_lib/engine/types';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

export type WeekdayTimeValues = Partial<Record<DayOfWeek, string>>;

interface WeekdayTimesProps {
  schoolName: string;
  value: WeekdayTimeValues;
  onChange: (value: WeekdayTimeValues) => void;
}

/** One time per weekday. An empty day uses the school's normal time. */
export function WeekdayTimes({ schoolName, value, onChange }: WeekdayTimesProps) {
  function change(day: DayOfWeek, time: string) {
    const { [day]: _previous, ...others } = value;
    onChange(time ? { ...others, [day]: time } : others);
  }

  return (
    <div className="flex flex-wrap gap-2">
      {WEEKDAYS.map((day) => (
        <label key={day} className="text-xs text-gray-600">
          {day}
          <input
            type="time"
            aria-label={`${schoolName} ${day}`}
            value={value[day]?.slice(0, 5) ?? ''}
            onChange={(event) => change(day, event.target.value)}
            className="block rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
      ))}
    </div>
  );
}
