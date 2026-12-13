import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  Plus,
  Download,
  Upload,
  ArrowUpDown,
  Eye,
  Pencil,
  Trash2,
  FileSpreadsheet,
  AlertTriangle,
  X,
  Printer,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ParticipantPrintModal } from '../components/common/ParticipantPrintModal.jsx';

export function ParticipantsPage() {
  const { can } = useAuth();
  const { addToast, subscribe } = useSync();
  const [searchParams] = useSearchParams();
  const presetFilter = searchParams.get('filter') || '';

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filtersMeta, setFiltersMeta] = useState({ states: [], districts: [] });
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [attDay, setAttDay] = useState('');
  const [attStatus, setAttStatus] = useState('');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);

  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [printParticipantId, setPrintParticipantId] = useState(null);

  useEffect(() => {
    if (presetFilter === 'pending') {
      setStatusFilter('Pending');
    } else if (presetFilter === 'verified') {
      setStatusFilter('Approved');
    } else {
      setStatusFilter('');
    }
    setPage(1);
  }, [presetFilter]);

  const loadFilters = useCallback(async () => {
    try {
      const res = await apiRequest('/api/participants/filters');
      setFiltersMeta(res);
    } catch {
      // ignore
    }
  }, []);

  const loadParticipants = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q,
        state: stateFilter,
        district: districtFilter,
        gender: genderFilter,
        overallStatus: statusFilter,
        attendanceDay: attDay,
        attendanceStatus: attStatus,
        sort,
        page: String(page),
        limit: '25',
      });
      const res = await apiRequest(`/api/participants?${params.toString()}`);
      setItems(res.items || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      addToast(err.message || 'Failed to fetch participants', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    q,
    stateFilter,
    districtFilter,
    genderFilter,
    statusFilter,
    attDay,
    attStatus,
    sort,
    page,
    addToast,
  ]);

  useEffect(() => {
    loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    loadParticipants();
    const unsub = subscribe(() => {
      loadParticipants();
    });
    return unsub;
  }, [loadParticipants, subscribe]);

  const handleDelete = async (p) => {
    if (!window.confirm(`Permanently delete ${p.full_name} (${p.registration_id})?`)) {
      return;
    }
    try {
      await apiRequest(`/api/participants/${p.id}`, { method: 'DELETE' });
      addToast(`Deleted ${p.full_name}`, 'success');
      loadParticipants();
    } catch (err) {
      addToast(err.message || 'Delete failed', 'error');
    }
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    if (!importFile) return;
    setImporting(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const res = await apiRequest('/api/participants/import', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setImportResult(res);
      addToast(`Imported ${res.importedCount} participant(s)`, 'success');
      loadParticipants();
      loadFilters();
    } catch (err) {
      addToast(err.message || 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#10213A]">
            {presetFilter === 'pending'
              ? 'Pending Verification Participants'
              : presetFilter === 'verified'
                ? 'Verified & Approved Participants'
                : 'Participant Directory'}
          </h2>
          <p className="text-xs text-slate-500">
            Showing {pagination.total} participant(s) • Sorted alphabetically (
            {sort === 'name_asc' ? 'A–Z' : 'Z–A'})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/participants/emergency-list"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Download minimal emergency CSV backup"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />
            Emergency List
          </a>
          {can('REPORTS_VIEW_EXPORT') && (
            <a
              href="/api/participants/export"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5 text-[#0D9488]" />
              Excel Export
            </a>
          )}
          {can('PARTICIPANTS_CREATE_EDIT') && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportResult(null);
                  setShowImport(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Bulk Import
              </button>
              <Link
                to="/participants/new"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                + ADD NEW PARTICIPANT
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search by full name, registration ID (BRYS2026-...), mobile, or email"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#10213A]"
            />
          </div>

          <select
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All States</option>
            {filtersMeta.states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={districtFilter}
            onChange={(e) => {
              setDistrictFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Districts</option>
            {filtersMeta.districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <select
            value={genderFilter}
            onChange={(e) => {
              setGenderFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Verification Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Pending">Pending</option>
            <option value="Requires Review">Requires Review</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            value={attDay}
            onChange={(e) => {
              setAttDay(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Attendance Day</option>
            <option value="1">Day 1 (27 Dec)</option>
            <option value="2">Day 2 (28 Dec)</option>
            <option value="3">Day 3 (29 Dec)</option>
          </select>

          <select
            value={attStatus}
            onChange={(e) => {
              setAttStatus(e.target.value);
              setPage(1);
            }}
            disabled={!attDay}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:opacity-50"
          >
            <option value="">Attendance Status</option>
            <option value="Present">Present</option>
            <option value="Late">Late</option>
            <option value="Excused">Excused</option>
            <option value="Absent">Absent</option>
          </select>

          <button
            type="button"
            onClick={() => setSort((s) => (s === 'name_asc' ? 'name_desc' : 'name_asc'))}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-800"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Sort: {sort === 'name_asc' ? 'A–Z' : 'Z–A'}
          </button>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#10213A] text-white text-[11px] uppercase tracking-wider">
                <th className="px-3 py-3">BRYS ID</th>
                <th className="px-3 py-3">Photo</th>
                <th className="px-3 py-3">Full Name</th>
                <th className="px-3 py-3">State / District</th>
                <th className="px-3 py-3">Mobile</th>
                <th className="px-3 py-3">Photo & Aadhaar</th>
                <th className="px-3 py-3">Overall</th>
                <th className="px-3 py-3">Room</th>
                <th className="px-3 py-3">Attendance (D1/D2/D3)</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    Loading participants...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    No participants match the current search or filters.
                  </td>
                </tr>
              ) : (
                items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#10213A] whitespace-nowrap">
                      {p.registration_id}
                    </td>
                    <td className="px-3 py-2.5">
                      {p.passportPhotoUrl ? (
                        <img
                          src={p.passportPhotoUrl}
                          alt={p.full_name}
                          className="w-9 h-9 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-xs">
                          {p.full_name?.charAt(0)?.toUpperCase() || '?'}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Link
                        to={`/participants/${p.id}`}
                        className="font-semibold text-[#10213A] hover:text-[#0D9488] hover:underline"
                      >
                        {p.full_name}
                      </Link>
                      <div className="text-[11px] text-slate-500">{p.registration_category}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800">{p.state}</div>
                      <div className="text-[11px] text-slate-500">{p.district}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{p.mobile}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={p.identity_status} />
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={p.overall_status} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                      {p.room_number ? `Room ${p.room_number}` : '—'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        {['day1', 'day2', 'day3'].map((k, idx) => {
                          const st = p.attendanceSummary?.[k] || 'Absent';
                          const cls =
                            st === 'Present'
                              ? 'bg-[#0D9488] text-white'
                              : st === 'Late'
                                ? 'bg-[#F59E0B] text-white'
                                : st === 'Excused'
                                  ? 'bg-slate-400 text-white'
                                  : 'bg-slate-200 text-slate-600';
                          return (
                            <span
                              key={k}
                              title={`Day ${idx + 1}: ${st}`}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${cls}`}
                            >
                              D{idx + 1}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/participants/${p.id}`}
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                          title="View Profile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setPrintParticipantId(p.id)}
                          className="p-1.5 rounded border border-[#C9A24D]/70 hover:bg-amber-50 text-[#10213A] cursor-pointer"
                          title="Print A4 Dossier"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {can('PARTICIPANTS_CREATE_EDIT') && (
                          <Link
                            to={`/participants/${p.id}/edit`}
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            title="Edit Participant"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Link>
                        )}
                        {can('PARTICIPANTS_DELETE') && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 rounded border border-red-200 hover:bg-red-50 text-red-600"
                            title="Delete Participant (Super Admin)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Excel/CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#0D9488]" />
                <h3 className="text-base font-bold text-[#10213A]">Bulk Excel / CSV Import</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-semibold text-slate-800">Expected Column Headers:</p>
              <p>
                <code>Full Name</code>, <code>Mobile</code>, <code>State</code>,{' '}
                <code>District</code>, <code>Gender</code>, <code>Email</code>,{' '}
                <code>Date of Birth</code>, <code>Accommodation Required</code>,{' '}
                <code>Category</code>
              </p>
              <p className="text-slate-500">
                Unique Registration IDs (BRYS2026-XXXX) are generated automatically.
              </p>
            </div>

            <form onSubmit={handleImportSubmit} className="space-y-4">
              <input
                type="file"
                accept=".xlsx,.csv"
                required
                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#10213A] file:text-white file:font-semibold"
              />
              {importResult && (
                <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                  Imported <strong>{importResult.importedCount}</strong> participant(s).
                  {importResult.skippedCount > 0 && (
                    <span> Skipped {importResult.skippedCount} invalid row(s).</span>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={importing || !importFile}
                  className="px-4 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {importing ? 'Importing...' : 'Upload & Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {printParticipantId && (
        <ParticipantPrintModal
          participantId={printParticipantId}
          onClose={() => setPrintParticipantId(null)}
        />
      )}
    </div>
  );
}
