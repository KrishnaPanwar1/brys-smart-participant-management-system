import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarCheck, Download, Search, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

const TABS = [
  { id: '1', label: 'DAY 1: 27 DECEMBER 2026' },
  { id: '2', label: 'DAY 2: 28 DECEMBER 2026' },
  { id: '3', label: 'DAY 3: 29 DECEMBER 2026' },
  { id: 'reports', label: 'ATTENDANCE REPORTS' },
];

export function AttendancePage({ showReports = false }) {
  const { day } = useParams();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const { isOnline, addToast, queueAttendanceOffline, subscribe } = useSync();

  const activeTab = showReports ? 'reports' : day || '1';
  const [dayData, setDayData] = useState(null);
  const [summaryReport, setSummaryReport] = useState(null);
  const [desks, setDesks] = useState([]);
  const [selectedDeskId, setSelectedDeskId] = useState(user?.assignedDeskId || '');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [correctModal, setCorrectModal] = useState(null);
  const [correctStatus, setCorrectStatus] = useState('Present');
  const [correctReason, setCorrectReason] = useState('');

  useEffect(() => {
    apiRequest('/api/desks')
      .then((res) => {
        setDesks(res.desks || []);
        if (!selectedDeskId && res.desks?.length > 0) {
          setSelectedDeskId(user?.assignedDeskId || res.desks[0].id);
        }
      })
      .catch(() => {});
  }, [selectedDeskId, user?.assignedDeskId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'reports') {
        const res = await apiRequest('/api/reports/three-day-attendance?format=json');
        setSummaryReport(res);
      } else {
        const params = new URLSearchParams({ q, status: statusFilter });
        const res = await apiRequest(`/api/attendance/day/${activeTab}?${params.toString()}`);
        setDayData(res);
      }
    } catch (err) {
      addToast(err.message || 'Failed to load attendance data', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeTab, q, statusFilter, addToast]);

  useEffect(() => {
    loadData();
    const unsub = subscribe(() => loadData());
    return unsub;
  }, [loadData, subscribe]);

  const handleMark = async (participantId, status = 'Present') => {
    const payload = {
      participantId,
      eventDay: Number(activeTab),
      status,
      deskId: selectedDeskId || null,
    };

    if (!isOnline) {
      queueAttendanceOffline(payload);
      return;
    }

    try {
      await apiRequest('/api/attendance/mark', { method: 'POST', body: payload });
      addToast(`Day ${activeTab} attendance marked ${status}!`, 'success');
      loadData();
    } catch (err) {
      if (err.isNetworkError) {
        queueAttendanceOffline(payload);
      } else if (err.status === 409 && err.data?.existingRecord) {
        const ex = err.data.existingRecord;
        addToast(
          `Already marked ${ex.status} at ${new Date(ex.markedAt).toLocaleTimeString()} (${ex.deskName})`,
          'warning'
        );
      } else {
        addToast(err.message || 'Failed to mark attendance', 'error');
      }
    }
  };

  const handleCorrectSubmit = async (e) => {
    e.preventDefault();
    if (!correctModal) return;
    try {
      await apiRequest(
        `/api/attendance/${correctModal.participantId}/day/${activeTab}/correct`,
        {
          method: 'PATCH',
          body: { status: correctStatus, reason: correctReason },
        }
      );
      addToast('Attendance correction recorded.', 'success');
      setCorrectModal(null);
      setCorrectReason('');
      loadData();
    } catch (err) {
      addToast(err.message || 'Correction failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#10213A]">Three-Day Attendance Management</h2>
          <p className="text-xs text-slate-500">
            Bhartiya Rashtriya Yuva Sansad Winter Session • 27–29 December 2026
          </p>
        </div>

        {activeTab !== 'reports' && (
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
            <span className="text-slate-500 font-medium">Marking Desk:</span>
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
        )}
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto gap-1 bg-white p-1.5 rounded-xl border border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              navigate(t.id === 'reports' ? '/attendance/reports' : `/attendance/day/${t.id}`)
            }
            className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              activeTab === t.id
                ? 'bg-[#10213A] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'reports' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              ['day1-attendance', 'Day 1 Report'],
              ['day2-attendance', 'Day 2 Report'],
              ['day3-attendance', 'Day 3 Report'],
              ['three-day-attendance', '3-Day Summary'],
            ].map(([repId, label]) => (
              <div
                key={repId}
                className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3 text-xs"
              >
                <span className="font-bold text-[#10213A]">{label}</span>
                <a
                  href={`/api/reports/${repId}?format=xlsx`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0D9488] text-white font-medium"
                >
                  <Download className="w-3 h-3" /> Excel
                </a>
                <a
                  href={`/api/reports/${repId}?format=pdf`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10213A] text-white font-medium"
                >
                  <Download className="w-3 h-3" /> PDF
                </a>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#10213A] text-white uppercase text-[11px]">
                    {(summaryReport?.columns || []).map((c) => (
                      <th key={c.key} className="px-3 py-2.5">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(summaryReport?.rows || []).map((row, idx) => (
                    <tr key={idx}>
                      {(summaryReport?.columns || []).map((c) => (
                        <td key={c.key} className="px-3 py-2.5">
                          {['day1', 'day2', 'day3'].includes(c.key) ? (
                            <StatusBadge status={row[c.key]} />
                          ) : (
                            row[c.key]
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Day Stats */}
          {dayData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                ['Total Participants', dayData.summary.totalParticipants, 'text-[#10213A]'],
                ['Present', dayData.summary.present, 'text-[#0D9488]'],
                ['Absent', dayData.summary.absent, 'text-slate-600'],
                ['Late Arrivals', dayData.summary.late, 'text-[#F59E0B]'],
                ['Excused Absences', dayData.summary.excused, 'text-slate-700'],
                ['Attendance %', `${dayData.summary.attendancePercentage}%`, 'text-[#0D9488]'],
              ].map(([label, val, cls]) => (
                <div key={label} className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">{label}</div>
                  <div className={`text-xl font-bold mt-1 ${cls}`}>{val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Filter & Search */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap gap-3">
            <div className="flex-1 min-w-[220px] relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search participant by name, BRYS2026 ID, or mobile..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Excused">Excused</option>
              <option value="Absent">Absent</option>
            </select>
          </div>

          {/* Participant Attendance List */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#10213A] text-white uppercase text-[11px]">
                    <th className="px-3 py-2.5">Reg ID</th>
                    <th className="px-3 py-2.5">Full Name</th>
                    <th className="px-3 py-2.5">State / District</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Desk & Time</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Loading attendance records...
                      </td>
                    </tr>
                  ) : (dayData?.records || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No participants found.
                      </td>
                    </tr>
                  ) : (
                    dayData.records.map((r) => (
                      <tr key={r.participant_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#10213A]">
                          {r.registration_id}
                        </td>
                        <td className="px-3 py-2.5">
                          <Link
                            to={`/participants/${r.participant_id}`}
                            className="font-semibold text-[#10213A] hover:underline"
                          >
                            {r.full_name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          {r.state} ({r.district})
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {r.marked_at
                            ? `${r.desk_name || 'Desk'} • ${new Date(r.marked_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {!r.attendance_id ? (
                            can('ATTENDANCE_MARK') && (
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleMark(r.participant_id, 'Present')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0D9488] hover:bg-teal-700 text-white font-semibold"
                                >
                                  <CalendarCheck className="w-3 h-3" />
                                  Mark Present
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMark(r.participant_id, 'Late')}
                                  className="px-2 py-1 rounded bg-[#F59E0B] text-white font-semibold"
                                >
                                  Late
                                </button>
                              </div>
                            )
                          ) : (
                            can('ATTENDANCE_CORRECT') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCorrectModal({
                                    participantId: r.participant_id,
                                    name: r.full_name,
                                    current: r.status,
                                  });
                                  setCorrectStatus(r.status);
                                }}
                                className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 font-medium"
                              >
                                Correct
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {correctModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCorrectSubmit}
            className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center gap-2 font-bold text-[#10213A]">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B]" />
              Correct Attendance — {correctModal.name}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Status
              </label>
              <select
                value={correctStatus}
                onChange={(e) => setCorrectStatus(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Excused">Excused</option>
                <option value="Absent">Absent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mandatory Correction Reason *
              </label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={correctReason}
                onChange={(e) => setCorrectReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold"
              >
                Save Correction
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
