'use client';

import { ChevronDown, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loadCollapsedGroups, saveCollapsedGroups } from './collapsed-groups-storage';
import { DAILY_NAV_ITEMS, DASHBOARD_NAV_ITEM, NAV_GROUPS, type NavItem } from './navigation';

function NavLink({
  item,
  active,
  onNavigate,
  railed = false,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
  /** Icon only, on a wide screen, while the sidebar is collapsed. */
  railed?: boolean;
}) {
  const Icon = item.icon;
  const year = useSearchParams().get('year');
  return (
    <Link
      href={item.byYear && year ? `${item.href}?year=${year}` : item.href}
      // Hovering loads the whole page ahead, so the click shows it at once. The app router's Link
      // takes this, but next/link's types do not list it yet.
      {...{ unstable_dynamicOnHover: true }}
      onClick={onNavigate}
      title={railed ? item.label : undefined}
      // As in the gym app: white labels on navy; the active row a lighter step with a light-red icon.
      className={`flex min-h-9 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
        active
          ? 'bg-white/15 font-medium text-white'
          : 'text-white/80 hover:bg-white/10 hover:text-white'
      }`}
    >
      <Icon size={16} className={active ? 'text-red-300' : 'text-white/70'} />
      <span className={railed ? 'lg:sr-only' : undefined}>{item.label}</span>
    </Link>
  );
}

interface SidebarProps {
  /** Leads out of the pick-up section when it sits inside a bigger app. */
  backLink?: NavItem;
  /** On phones, a host app's own menu button can open and close the sidebar instead of ours. */
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({ backLink, mobileOpen: hostOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const [ownOpen, setOwnOpen] = useState(false);
  const hosted = hostOpen !== undefined;
  const mobileOpen = hosted ? hostOpen : ownOpen;
  // On a wide screen, closing the menu leaves a strip of icons, as in the gym app.
  const [ownCollapsed, setOwnCollapsed] = useState(false);
  const railed = hosted ? !hostOpen : ownCollapsed;
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const stored = loadCollapsedGroups(window.localStorage);
    if (stored.length > 0) {
      setCollapsedGroupIds(new Set(stored));
    }
  }, []);

  const isActive = (href: string) =>
    href === '/asp' ? pathname === '/asp' : pathname.startsWith(href);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroupIds((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      saveCollapsedGroups(window.localStorage, [...next]);
      return next;
    });
  };

  const wide = () => window.matchMedia('(min-width: 1024px)').matches;
  const closeMobile = () => (hosted ? onMobileClose?.() : setOwnOpen(false));
  // Picking a page shuts the phone overlay; on a wide screen only the menu button collapses.
  const afterNavigate = () => {
    if (!wide()) {
      closeMobile();
    }
  };
  const toggleMenu = () => (wide() ? setOwnCollapsed((current) => !current) : setOwnOpen(true));

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2">
      {backLink && (
        <>
          <NavLink item={backLink} active={false} onNavigate={afterNavigate} railed={railed} />
          <div className="mx-1 my-2 border-t" style={{ borderColor: 'rgba(255, 255, 255, 0.1)' }} />
        </>
      )}
      <NavLink
        item={DASHBOARD_NAV_ITEM}
        active={isActive(DASHBOARD_NAV_ITEM.href)}
        onNavigate={afterNavigate}
        railed={railed}
      />
      <div className="mx-1 my-2 border-t" style={{ borderColor: 'rgba(255, 255, 255, 0.1)' }} />
      {DAILY_NAV_ITEMS.map((item) => (
        <NavLink
          key={item.href}
          item={item}
          active={isActive(item.href)}
          onNavigate={afterNavigate}
          railed={railed}
        />
      ))}
      <div className="mx-1 my-2 border-t" style={{ borderColor: 'rgba(255, 255, 255, 0.1)' }} />
      {NAV_GROUPS.map((group) => {
        const collapsed = collapsedGroupIds.has(group.id);
        return (
          <div key={group.id}>
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-xs font-medium text-white/60 hover:text-white ${railed ? 'lg:hidden' : ''}`}
              aria-expanded={!collapsed}
            >
              <span>{group.label}</span>
              <ChevronDown
                size={14}
                style={{ transform: collapsed ? 'rotate(-90deg)' : undefined }}
              />
            </button>
            {/* The icon strip has no group headings to reopen a group, so it shows every item. */}
            {(!collapsed || railed) &&
              group.items.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  active={isActive(item.href)}
                  onNavigate={afterNavigate}
                  railed={railed}
                />
              ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <>
      {!hosted && (
        <button
          type="button"
          onClick={toggleMenu}
          className="fixed top-3 left-3 z-50 rounded-md p-2 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
          aria-label="Toggle navigation"
          aria-expanded={!ownCollapsed}
        >
          <Menu size={20} />
        </button>
      )}

      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={closeMobile}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              closeMobile();
            }
          }}
          aria-label="Close navigation overlay"
        />
      )}

      <aside
        // A host app with a fixed top bar sets --asp-top so the sidebar opens below it.
        className={`fixed top-[var(--asp-top,0px)] bottom-0 left-0 z-50 flex w-60 flex-col bg-[var(--navy)] pt-2 transition-[transform,width] duration-200 lg:static lg:z-auto lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${railed ? 'lg:w-16' : ''}`}
      >
        <button
          type="button"
          onClick={closeMobile}
          className="mr-3 ml-auto rounded-md p-1 text-white/80 lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
        {nav}
      </aside>
    </>
  );
}
