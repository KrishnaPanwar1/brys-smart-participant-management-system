import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  Monitor,
  CalendarCheck,
  Building2,
  FileBarChart2,
  UserCog,
  Settings,
  LogOut,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  X,
  Landmark,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { user, can, logout } = useAuth();
  const location = useLocation();
  const [openGroups, setOpenGroups] = useState({
    participants: true,
    verification: true,
    desk: true,
    attendance: true,
    hospitality: true,
  });

  const toggleGroup = (key) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navItems = [
    {
      type: 'link',
      to: '/',
      label: 'Dashboard',
      icon: LayoutDashboard,
      show: true,
    },
    {
      type: 'group',
      key: 'participants',
      label: 'Participants',
      icon: Users,
      show: can('PARTICIPANTS_VIEW'),
      children: [
        { to: '/participants', label: 'All Participants', show: true },
        {
          to: '/participants/new',
          label: 'Add Participant',
          show: can('PARTICIPANTS_CREATE_EDIT'),
        },
        {
          to: '/participants?filter=pending',
          label: 'Pending Verification',
          show: true,
        },
        {
          to: '/participants?filter=verified',
          label: 'Verified Participants',
          show: true,
        },
      ],
    },
    {
      type: 'group',
      key: 'verification',
      label: 'Verification',
      icon: ShieldCheck,
      show: can('VERIFICATION_MANAGE'),
      children: [
        { to: '/verification/identity', label: 'Identity Verification', show: true },
        { to: '/verification/aadhaar', label: 'Aadhaar Document Review', show: true },
      ],
    },
    {
      type: 'group',
      key: 'desk',
      label: 'Registration Desk',
      icon: Monitor,
      show: can('PARTICIPANTS_VIEW'),
      children: [
        { to: '/desk/search', label: 'Participant Search', show: true },
        { to: '/desk/activity', label: 'Registration Activity', show: true },
      ],
    },
    {
      type: 'group',
      key: 'attendance',
      label: 'Attendance',
      icon: CalendarCheck,
      show: can('PARTICIPANTS_VIEW'),
      children: [
        { to: '/attendance/day/1', label: 'Day 1 – 27 December', show: true },
        { to: '/attendance/day/2', label: 'Day 2 – 28 December', show: true },
        { to: '/attendance/day/3', label: 'Day 3 – 29 December', show: true },
        { to: '/attendance/reports', label: 'Attendance Reports', show: true },
      ],
    },
    {
      type: 'group',
      key: 'hospitality',
      label: 'Hospitality',
      icon: Building2,
      show: can('HOSPITALITY_MANAGE'),
      children: [
        { to: '/hospitality/accommodation', label: 'Accommodation', show: true },
        { to: '/hospitality/rooms', label: 'Room Allocation', show: true },
      ],
    },
    {
      type: 'link',
      to: '/reports',
      label: 'Reports & Exports',
      icon: FileBarChart2,
      show: can('REPORTS_VIEW_EXPORT'),
    },
    {
      type: 'link',
      to: '/users',
      label: 'Team & Users',
      icon: UserCog,
      show: can('USERS_MANAGE'),
    },
    {
      type: 'link',
      to: '/settings',
      label: 'Settings',
      icon: Settings,
      show: can('SETTINGS_MANAGE'),
    },
  ];

  const isLinkActive = (to) => {
    if (to.includes('?')) {
      return location.pathname + location.search === to;
    }
    if (to === '/') return location.pathname === '/';
    return location.pathname === to && !location.search;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#10213A] text-white select-none border-r-4 border-[#C9A24D]">
      {/* Gold-Blue Damask Header */}
      <div className="gold-blue-frame px-4 py-4 border-b-2 border-[#C9A24D] flex items-center justify-between gap-2">
        {!collapsed && (
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-[#10213A]/90 border border-[#C9A24D] flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="min-w-0">
              <span className="font-formal font-bold text-xs tracking-wide block truncate text-white">
                BRYS DELEGATE AFFAIRS HUB
              </span>
              <p className="text-[10px] text-amber-100/85 truncate">
                Super Admin Console
              </p>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:inline-flex p-1.5 rounded hover:bg-[#172F4D] text-amber-200 cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded hover:bg-[#172F4D] text-slate-300"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
        {navItems
          .filter((item) => item.show)
          .map((item) => {
            const Icon = item.icon;
            if (item.type === 'link') {
              const active = isLinkActive(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    active
                      ? 'bg-[#172F4D] text-white border-l-4 border-[#C9A24D] shadow-xs'
                      : 'text-slate-300 hover:bg-[#172F4D]/70 hover:text-white'
                  }`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0 text-[#F59E0B]" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              );
            }

            const visibleChildren = item.children.filter((c) => c.show);
            if (visibleChildren.length === 0) return null;
            const isOpen = openGroups[item.key];

            return (
              <div key={item.key} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    if (collapsed) setCollapsed(false);
                    toggleGroup(item.key);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-[#172F4D]/70 cursor-pointer"
                  title={collapsed ? item.label : undefined}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0 text-[#C9A24D]" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed &&
                    (isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    ))}
                </button>
                {!collapsed && isOpen && (
                  <div className="pl-9 pr-1 space-y-0.5">
                    {visibleChildren.map((child) => {
                      const active = isLinkActive(child.to);
                      return (
                        <NavLink
                          key={child.to}
                          to={child.to}
                          onClick={() => setMobileOpen(false)}
                          className={`block px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[#0D9488] text-white'
                              : 'text-slate-300 hover:bg-[#172F4D] hover:text-white'
                          }`}
                        >
                          {child.label}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
      </nav>

      <div className="p-3 border-t border-[#C9A24D]/35 space-y-2">
        {!collapsed && user && (
          <div className="px-2.5 py-2 rounded-lg bg-[#172F4D]/80 border border-[#C9A24D]/30 text-xs">
            <div className="font-semibold text-white truncate">{user.fullName}</div>
            <div className="text-[#F59E0B] text-[10px] font-semibold truncate">
              {user.role.replace(/_/g, ' ')}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-red-600/80 text-white transition-colors cursor-pointer"
          title="Logout"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 no-print ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
