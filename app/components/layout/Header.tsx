'use client';

import { usePathname } from 'next/navigation';

const pageTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/students': 'Students',
  '/schools': 'Schools',
  '/guardians': 'Guardians',
  '/enrollments': 'Enrollments',
  '/calendar-rules': 'Calendar Rules',
  '/attendance': 'Attendance',
  '/kids-and-schools': 'Kids & Schools',
  '/route-management': 'Route Management',
  '/route-history': 'Route History',
  '/settings': 'Settings',
  '/import': 'Import',
  '/daily-check': 'Daily Check',
  '/vehicles': 'Vehicles',
  '/staff': 'Staff',
  '/staff-schedule': 'Staff Schedule',
  '/waitlist': 'Waitlist',
  '/former-students': 'Former Students',
  '/audit': 'Audit Log',
};

export function Header() {
  const pathname = usePathname();

  const title =
    pageTitles[pathname] ||
    Object.entries(pageTitles).find(([path]) => path !== '/' && pathname.startsWith(path))?.[1] ||
    '';

  return (
    <header
      className="flex h-14 items-center border-b px-6 lg:px-8"
      style={{ borderColor: 'var(--color-gray-200)' }}
    >
      <h1 className="text-lg font-semibold pl-10 lg:pl-0">{title}</h1>
    </header>
  );
}
