import {
  Archive,
  Backpack,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Car,
  FileText,
  HardHat,
  History,
  LayoutDashboard,
  ListChecks,
  ListOrdered,
  Route,
  School,
  ScrollText,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';

export interface NavItem {
  /** Shows a school year: moving between these keeps the one chosen. */
  byYear?: boolean;
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const DASHBOARD_NAV_ITEM: NavItem = {
  href: '/asp',
  label: 'Dashboard',
  icon: LayoutDashboard,
};

export const DAILY_NAV_ITEMS: NavItem[] = [
  { href: '/asp/route-management', label: 'Route Management', icon: Route },
  { href: '/asp/calendar-rules', label: 'Calendar Rules', icon: CalendarDays },
  { href: '/asp/kids-and-schools', label: 'Kids & Schools', icon: Backpack },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'records',
    label: 'Records',
    items: [
      { href: '/asp/students', label: 'Students', icon: Users, byYear: true },
      { href: '/asp/schools', label: 'Schools', icon: School, byYear: true },
      { href: '/asp/guardians', label: 'Guardians', icon: UserCheck },
      { href: '/asp/enrollments', label: 'Enrollments', icon: FileText, byYear: true },
      { href: '/asp/renewals', label: 'Renewals', icon: CalendarCheck, byYear: true },
      { href: '/asp/waitlist', label: 'Waitlist', icon: ListOrdered, byYear: true },
      { href: '/asp/opening', label: 'Year Opening', icon: ListChecks, byYear: true },
      { href: '/asp/former-students', label: 'Former Students', icon: Archive },
    ],
  },
  {
    id: 'fleet-staff',
    label: 'Fleet & Staff',
    items: [
      { href: '/asp/vehicles', label: 'Vehicles', icon: Car },
      { href: '/asp/staff', label: 'Staff', icon: HardHat },
      { href: '/asp/staff-schedule', label: 'Staff Schedule', icon: CalendarClock },
    ],
  },
  {
    id: 'admin',
    label: 'Admin',
    items: [
      { href: '/asp/settings', label: 'Settings', icon: Settings },
      { href: '/asp/audit', label: 'Audit Log', icon: ScrollText },
      { href: '/asp/route-history', label: 'Route History', icon: History },
    ],
  },
];

export const navItems: NavItem[] = [
  DASHBOARD_NAV_ITEM,
  ...DAILY_NAV_ITEMS,
  ...NAV_GROUPS.flatMap((group) => group.items),
];
