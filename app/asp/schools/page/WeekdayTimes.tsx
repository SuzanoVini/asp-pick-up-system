'use client';

import { useState } from 'react';
import { Checkbox } from '@/asp/_components/ui/RecordForm/fields';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

export type WeekdayTimeValues = Partial<Record<DayOfWeek, string>>;

const DAY_NAMES: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};

interface WeekdayTimesProps {
  schoolName: string;
  value: WeekdayTimeValues;
  onChange: (value: WeekdayTimeValues) => void;
}

/**
 * Days the school always finishes at a different time, behind one tick box: tick it, tick the days,
 * enter each day's time. A day left unticked uses the school's normal time.
 */
export function WeekdayTimes({ schoolName, value, onChange }: WeekdayTimesProps) {
  const saved = WEEKDAYS.filter((day) => value[day]);
  const [isOn, setIsOn] = useState(saved.length > 0);
  // Ticked days, including one whose time is not entered yet.
  const [ticked, setTicked] = useState<DayOfWeek[]>(saved);

  function turn(on: boolean) {
    setIsOn(on);
    if (!on) {
      setTicked([]);
      onChange({});
    }
  }

  function tick(day: DayOfWeek, on: boolean) {
    setTicked((days) => (on ? [...days, day] : days.filter((item) => item !== day)));
    if (!on) {
      const { [day]: _removed, ...others } = value;
      onChange(others);
    }
  }

  function setTime(day: DayOfWeek, time: string) {
    const { [day]: _previous, ...others } = value;
    onChange(time ? { ...others, [day]: time } : others);
  }

  return (
    <div className="space-y-2">
      <Checkbox checked={isOn} onChange={turn}>
        Finishes at a different time on some days
      </Checkbox>
      {isOn && (
        <div className="space-y-2 pl-6">
          {WEEKDAYS.map((day) => {
            const isTicked = ticked.includes(day);
            return (
              <div key={day} className="flex min-h-8 flex-wrap items-center gap-3">
                <span className="w-28">
                  <Checkbox checked={isTicked} onChange={(on) => tick(day, on)}>
                    {DAY_NAMES[day]}
                  </Checkbox>
                </span>
                {isTicked && (
                  <label className="flex items-center gap-2 text-xs text-gray-600">
                    finishes at
                    <input
                      type="time"
                      required
                      aria-label={`${schoolName} ${DAY_NAMES[day]} time`}
                      value={value[day]?.slice(0, 5) ?? ''}
                      onChange={(event) => setTime(day, event.target.value)}
                      className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                    />
                  </label>
                )}
              </div>
            );
          })}
          <p className="text-xs text-gray-500">
            A time earlier than the school&apos;s usual one shows that day as an early dismissal
            (ED) for its children, every week.
          </p>
        </div>
      )}
    </div>
  );
}
