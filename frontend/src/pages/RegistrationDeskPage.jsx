import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Monitor, Activity } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function RegistrationDeskPage({ mode = 'search' }) {
  const { user, can } = useAuth();
  const { isOnline, addToast, queueAttendanceOffline, subscribe } = useSync();

  const [desks, setDesks] = useState([]);
  const [selectedDeskId, setSelectedDeskId] = useState(user?.assignedDeskId || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [activityFeed, setActivityFeed] = useState([]);

  const loadDesksAndFeed = useCallback(async () => {
    try {
      const [dRes, fRes] = await Promise.all([
        apiRequest('/api/desks'),
        apiRequest('/api/desks/activity'),
      ]);
      setDesks(dRes.desks || []);
      if (!selectedDeskId && dRes.desks?.length > 0) {
        setSelectedDeskId(user?.assignedDeskId || dRes.desks[0].id);
      }
      setActivityFeed(fRes.feed || []);
    } catch {
      // ignore
    }
  }, [selectedDeskId, user?.assignedDeskId]);

  useEffect(() => {
    loadDesksAndFeed();
    const unsub = subscribe(() => loadDesksAndFeed());
    return unsub;
  }, [loadDesksAndFeed, subscribe]);

  useEffect(() => {
    if (mode !== 'search') return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest(
          `/api/participants?q=${encodeURIComponent(searchQuery)}&limit=25`
        );
        setSearchResults(res.items || []);
      } catch {
        // ignore
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [mode, searchQuery]);

  const handleQuickMark = async (participant, day) => {
    const payload = {
      participantId: participant.id,
      eventDay: day,
      status: 'Present',
      deskId: selectedDeskId || null,
    };

    if (!isOnline) {
      queueAttendanceOffline(payload);
      return;
    }

    try {
      await apiRequest('/api/attendance/mark', { method: 'POST', body: payload });
      addToast(`Day ${day} marked Present for ${participant.full_name}`, 'success');
      const res = await apiRequest(
        `/api/participants?q=${encodeURIComponent(searchQuery)}&limit=25`
      );
      setSearchResults(res.items || []);
      loadDesksAndFeed();
    } catch (err) {
      if (err.isNetworkError) {
        queueAttendanceOffline(payload);
      } else {
        addToast(err.message || 'Failed to mark attendance', 'error');
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#10213A]">
            {mode === 'activity'
              ? 'Live Registration Desk Activity'
              : 'Registration Desk Participant Search'}
          </h2>
          <p className="text-xs text-slate-500">
            Multi-desk synchronised check-in • Active desk is recorded on every attendance entry
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
          <Monitor className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span className="font-medium text-slate-600">Active Desk:</span>
          <select
            value={selectedDeskId}
            onChange={(e) => setSelectedDeskId(e.target.value)}
            className="font-semibold text-[#10213A] bg-transparent focus:outline-none"
          >
            <option value="">Unassigned</option>
            {desks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === 'search' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Instant desk search by Name, BRYS2026 ID, Mobile, or Email..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="divide-y divide-slate-100">
            {searchResults.map((p) => (
              <div
                key={p.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[#10213A]">{p.registration_id}</span>
                  <div>
                    <Link
                      to={`/participants/${p.id}`}
                      className="font-semibold text-sm text-[#10213A] hover:underline"
                    >
                      {p.full_name}
                    </Link>
                    <div className="text-slate-500">
                      {p.district}, {p.state} • {p.mobile}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={p.overall_status} />
                  {can('ATTENDANCE_MARK') &&
                    [1, 2, 3].map((d) => {
                      const st = p.attendanceSummary?.[`day${d}`] || 'Absent';
                      return st === 'Absent' ? (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleQuickMark(p, d)}
                          className="px-2.5 py-1 rounded bg-[#0D9488] text-white font-semibold"
                        >
                          Mark D{d}
                        </button>
                      ) : (
                        <span
                          key={d}
                          className="px-2 py-1 rounded bg-teal-100 text-teal-800 font-semibold"
                        >
                          D{d}: {st} ✓
                        </span>
                      );
                    })}
                  <Link
                    to={`/participants/${p.id}`}
                    className="px-3 py-1 rounded border border-slate-300 font-medium text-slate-700"
                  >
                    Profile
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'activity' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {desks.map((d) => (
              <div key={d.id} className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#10213A]">{d.name}</span>
                  <StatusBadge status={d.is_active ? 'Active' : 'Inactive'} />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{d.location || d.code}</div>
                <div className="text-xs font-medium text-slate-700 mt-2">
                  Assigned Volunteers: <strong>{d.assigned_volunteers_count}</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#10213A]">
                Live Registration & Attendance Feed
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="px-3 py-2.5">BRYS ID</th>
                    <th className="px-3 py-2.5">Participant Name</th>
                    <th className="px-3 py-2.5">Action Performed</th>
                    <th className="px-3 py-2.5">Volunteer</th>
                    <th className="px-3 py-2.5">Desk</th>
                    <th className="px-3 py-2.5">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activityFeed.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No registration desk activity recorded yet.
                      </td>
                    </tr>
                  ) : (
                    activityFeed.map((f) => (
                      <tr key={f.id}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#10213A]">
                          {f.registration_id}
                        </td>
                        <td className="px-3 py-2.5 font-medium">{f.participant_name}</td>
                        <td className="px-3 py-2.5">
                          Day {f.event_day} — <StatusBadge status={f.status} />
                        </td>
                        <td className="px-3 py-2.5">{f.volunteer_name}</td>
                        <td className="px-3 py-2.5 font-medium">{f.desk_name}</td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {new Date(f.marked_at).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
