import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Users,
  CheckCircle2,
  Clock,
  XCircle,
  CalendarCheck,
  UserX,
  Building2,
  RefreshCw,
  ArrowUpRight,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { subscribe } = useSync();
  const navigate = useNavigate();

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest('/api/dashboard');
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load dashboard statistics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const unsub = subscribe(() => {
      loadDashboard();
    });
    return unsub;
  }, [loadDashboard, subscribe]);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-slate-600">
        Loading Delegate Affairs Hub dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center justify-between">
        <span>{error || 'Unable to load dashboard'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded bg-[#10213A] text-white text-xs font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const s = data.stats;
  const statCards = [
    {
      label: 'Total Registered Participants',
      value: s.totalRegistered,
      icon: Users,
      accent: 'border-l-[#10213A]',
      to: '/participants',
    },
    {
      label: 'Approved / Verified',
      value: s.approvedParticipants,
      icon: CheckCircle2,
      accent: 'border-l-[#0D9488]',
      to: '/participants?filter=verified',
    },
    {
      label: 'Pending Verification',
      value: s.pendingVerification,
      icon: Clock,
      accent: 'border-l-[#F59E0B]',
      to: '/participants?filter=pending',
    },
    {
      label: 'Rejected Documents',
      value: s.rejectedDocuments,
      icon: XCircle,
      accent: 'border-l-red-600',
      to: '/verification/identity',
    },
    {
      label: 'Day 1 Attendance (27 Dec)',
      value: s.day1Attendance,
      icon: CalendarCheck,
      accent: 'border-l-[#172F4D]',
      to: '/attendance/day/1',
    },
    {
      label: 'Day 2 Attendance (28 Dec)',
      value: s.day2Attendance,
      icon: CalendarCheck,
      accent: 'border-l-[#172F4D]',
      to: '/attendance/day/2',
    },
    {
      label: 'Day 3 Attendance (29 Dec)',
      value: s.day3Attendance,
      icon: CalendarCheck,
      accent: 'border-l-[#172F4D]',
      to: '/attendance/day/3',
    },
    {
      label: 'Participants Not Arrived',
      value: s.notArrived,
      icon: UserX,
      accent: 'border-l-slate-500',
      to: '/participants',
    },
  ];

  const maxStateCount = Math.max(
    1,
    ...(data.stateDistribution || []).map((x) => x.count)
  );

  const verificationPct =
    s.totalRegistered > 0
      ? Math.round((s.approvedParticipants / s.totalRegistered) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Formal Banner Header with Gold-Blue Frame */}
      <div className="gold-blue-frame p-1 rounded-xl shadow-sm">
        <div className="bg-white/95 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#10213A] font-formal">
              Delegate Affairs Hub
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Live database intelligence across Desk 01, Desk 02, Desk 03, Delegate Affairs &
              Accommodation
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/participants/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-xs font-semibold border border-[#C9A24D]/70 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#F59E0B]" />
              Register Participant
            </Link>
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#C9A24D]/60 text-xs font-semibold text-[#10213A] hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => navigate(card.to)}
              className={`text-left bg-white/95 rounded-xl gold-blue-card interactive-card border-l-4 ${card.accent} p-4 cursor-pointer group`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">{card.label}</span>
                <div className="flex items-center gap-1">
                  <Icon className="w-4 h-4 text-slate-400 group-hover:text-[#10213A]" />
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#C9A24D]" />
                </div>
              </div>
              <div className="text-2xl font-bold text-[#10213A] mt-2 font-formal">
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Verification Progress Bar */}
      <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#10213A] font-formal">
            Overall Delegate Verification Completion
          </span>
          <span className="font-semibold text-[#0D9488]">
            {s.approvedParticipants} / {s.totalRegistered} Approved ({verificationPct}%)
          </span>
        </div>
        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
          <div
            className="h-full bg-gradient-to-r from-[#10213A] via-[#0D9488] to-[#C9A24D] transition-all duration-500"
            style={{ width: `${verificationPct}%` }}
          />
        </div>
      </div>

      {/* Sections A, B, C */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white/95 rounded-xl gold-blue-card p-4">
          <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-[#10213A]">A. Recent Registrations</h3>
            <Link to="/participants" className="text-xs font-semibold text-[#0D9488] hover:underline">
              View All
            </Link>
          </div>
          {data.recentRegistrations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No participants registered yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentRegistrations.map((p) => (
                <Link
                  key={p.id}
                  to={`/participants/${p.id}`}
                  className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {p.full_name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {p.registration_id} • {p.state}
                    </div>
                  </div>
                  <StatusBadge status={p.overall_status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/95 rounded-xl gold-blue-card p-4">
          <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-[#10213A]">B. Recently Verified</h3>
            <Link to="/verification/identity" className="text-xs font-semibold text-[#0D9488] hover:underline">
              Queue
            </Link>
          </div>
          {data.recentVerifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No verifications recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentVerifications.map((v) => (
                <Link
                  key={v.id}
                  to={`/participants/${v.id}`}
                  className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded px-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {v.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      <span className="font-mono">{v.registration_id}</span> • By{' '}
                      {v.verified_by_name || 'Verifier'}
                    </div>
                  </div>
                  <StatusBadge status={v.identity_status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/95 rounded-xl gold-blue-card p-4">
          <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-[#10213A]">C. Recent Attendance Activity</h3>
            <Link to="/desk/activity" className="text-xs font-semibold text-[#0D9488] hover:underline">
              Live Feed
            </Link>
          </div>
          {data.recentAttendance.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No attendance marked yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentAttendance.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {a.full_name} (<span className="font-mono">{a.registration_id}</span>)
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Day {a.event_day} • {a.desk_name || 'Desk'} •{' '}
                      {new Date(a.marked_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sections D, E, F */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#10213A]">D. Day-wise Attendance Statistics</h3>
          <div className="space-y-3">
            {data.dayWiseAttendance.map((d) => (
              <div key={d.eventDay} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{d.label}</span>
                  <span className="text-slate-600">
                    Present: <strong>{d.present}</strong> ({d.percentage}%) • Late: {d.late}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0D9488] rounded-full transition-all duration-300"
                    style={{ width: `${d.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#10213A]">E. State-wise Distribution</h3>
          {data.stateDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No state data yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {data.stateDistribution.map((row) => (
                <div key={row.state} className="flex items-center gap-3 text-xs">
                  <span className="w-32 truncate font-medium text-slate-700">{row.state}</span>
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#10213A] rounded-full"
                      style={{ width: `${Math.round((row.count / maxStateCount) * 100)}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-semibold text-[#10213A]">{row.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#C9A24D]" />
            <h3 className="text-sm font-bold text-[#10213A]">F. Accommodation Statistics</h3>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-lg font-bold text-[#10213A]">
                {data.accommodationStats.requiring_accommodation || 0}
              </div>
              <div className="text-[11px] text-slate-500">Required</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-lg font-bold text-[#10213A]">
                {data.accommodationStats.allocated_count || 0}
              </div>
              <div className="text-[11px] text-slate-500">Allocated</div>
            </div>
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200">
              <div className="text-lg font-bold text-[#0D9488]">
                {data.accommodationStats.checked_in_count || 0}
              </div>
              <div className="text-[11px] text-teal-800">Checked In</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-lg font-bold text-slate-700">
                {data.accommodationStats.total_bed_capacity || 0}
              </div>
              <div className="text-[11px] text-slate-500">Total Beds</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
