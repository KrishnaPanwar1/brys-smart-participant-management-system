import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ShieldCheck,
  CalendarCheck,
  Building2,
  CheckCircle2,
  LogOut,
  Wifi,
  WifiOff,
  Monitor,
  RefreshCw,
  AlertTriangle,
  Users,
  Landmark,
  X,
  Printer,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { DocumentViewer } from '../components/common/DocumentViewer.jsx';
import { ParticipantPrintModal } from '../components/common/ParticipantPrintModal.jsx';

const EVENT_DAYS = [
  { day: 1, title: 'Day 1 (27 Dec)' },
  { day: 2, title: 'Day 2 (28 Dec)' },
  { day: 3, title: 'Day 3 (29 Dec)' },
];

const QUICK_FILTERS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'Pending' },
  { label: 'Approved', value: 'Approved' },
  { label: 'Review', value: 'Requires Review' },
  { label: 'Rejected', value: 'Rejected' },
];

export function StaffOperationsDashboard() {
  const { user, can, logout } = useAuth();
  const {
    isOnline,
    realtimeConnected,
    offlineQueue,
    syncingQueue,
    syncOfflineQueue,
    queueAttendanceOffline,
    subscribe,
    addToast,
    toasts,
    dismissToast,
  } = useSync();

  const [stats, setStats] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [desks, setDesks] = useState([]);
  const [selectedDeskId, setSelectedDeskId] = useState(user?.assignedDeskId || '');

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loadingList, setLoadingList] = useState(true);

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [verifForm, setVerifForm] = useState({
    photoMatched: false,
    aadhaarVisuallyInspected: false,
    nameMatched: false,
    dobMatched: false,
    identityRemarks: '',
  });
  const [savingVerif, setSavingVerif] = useState(false);

  const [attRemarks, setAttRemarks] = useState('');

  const [allocRoomId, setAllocRoomId] = useState('');
  const [roomRemarks, setRoomRemarks] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);
  const [arrivalForm, setArrivalForm] = useState({
    reportingDate: '',
    reportingTime: '',
    arrivalInfo: '',
    accommodationRequired: false,
  });
  const [savingArrival, setSavingArrival] = useState(false);
  const [printParticipantId, setPrintParticipantId] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams({ q, overallStatus: statusFilter, limit: '100' });
      const [dashRes, partRes, accomRes, desksRes] = await Promise.all([
        apiRequest('/api/dashboard'),
        apiRequest(`/api/participants?${params.toString()}`),
        apiRequest('/api/hospitality/accommodation'),
        apiRequest('/api/desks'),
      ]);
      setStats(dashRes.stats || null);
      setParticipants(partRes.items || []);
      setRooms(accomRes.rooms || []);
      setDesks(desksRes.desks || []);
      if (!selectedDeskId && desksRes.desks?.length > 0) {
        setSelectedDeskId(user?.assignedDeskId || desksRes.desks[0].id);
      }
      if (!selectedId && partRes.items?.length > 0) {
        setSelectedId(partRes.items[0].id);
      }
    } catch (err) {
      addToast(err.message || 'Failed to load dashboard data', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [q, statusFilter, selectedDeskId, user?.assignedDeskId, selectedId, addToast]);

  const loadParticipantDetail = useCallback(
    async (pid) => {
      if (!pid) {
        setDetail(null);
        return;
      }
      setLoadingDetail(true);
      try {
        const res = await apiRequest(`/api/participants/${pid}`);
        setDetail(res);
        const v = res.verification || {};
        setVerifForm({
          photoMatched: Boolean(v.photo_matched),
          aadhaarVisuallyInspected: Boolean(v.aadhaar_visually_inspected),
          nameMatched: Boolean(v.name_matched),
          dobMatched: Boolean(v.dob_matched),
          identityRemarks: v.identity_remarks || '',
        });
        setAllocRoomId(res.roomAllocation?.room_id || '');
        setRoomRemarks(res.roomAllocation?.remarks || '');
        setArrivalForm({
          reportingDate: res.participant?.reporting_date
            ? String(res.participant.reporting_date).slice(0, 10)
            : '',
          reportingTime: res.participant?.reporting_time || '',
          arrivalInfo: res.participant?.arrival_info || '',
          accommodationRequired: Boolean(res.participant?.accommodation_required),
        });
      } catch (err) {
        addToast(err.message || 'Failed to load participant details', 'error');
      } finally {
        setLoadingDetail(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadParticipantDetail(selectedId);
  }, [selectedId, loadParticipantDetail]);

  useEffect(() => {
    const unsub = subscribe(() => {
      loadOverview();
      if (selectedId) loadParticipantDetail(selectedId);
    });
    return unsub;
  }, [subscribe, loadOverview, loadParticipantDetail, selectedId]);

  const handleVerifyDecision = async (identityStatus) => {
    if (!selectedId) return;
    setSavingVerif(true);
    try {
      await apiRequest(`/api/verification/${selectedId}/identity`, {
        method: 'POST',
        body: {
          photoMatched: identityStatus === 'Verified' ? true : verifForm.photoMatched,
          aadhaarVisuallyInspected:
            identityStatus === 'Verified' ? true : verifForm.aadhaarVisuallyInspected,
          nameMatched: identityStatus === 'Verified' ? true : verifForm.nameMatched,
          dobMatched: verifForm.dobMatched,
          identityStatus,
          identityRemarks: verifForm.identityRemarks,
        },
      });
      addToast(`Participant marked ${identityStatus}.`, 'success');
      await Promise.all([loadOverview(), loadParticipantDetail(selectedId)]);
    } catch (err) {
      addToast(err.message || 'Verification update failed', 'error');
    } finally {
      setSavingVerif(false);
    }
  };

  const handleMarkAttendance = async (day, status = 'Present') => {
    if (!selectedId) return;
    const payload = {
      participantId: selectedId,
      eventDay: day,
      status,
      deskId: selectedDeskId || null,
      remarks: attRemarks || '',
    };

    if (!isOnline) {
      queueAttendanceOffline(payload);
      return;
    }

    try {
      await apiRequest('/api/attendance/mark', { method: 'POST', body: payload });
      addToast(`Day ${day} attendance marked ${status}!`, 'success');
      setAttRemarks('');
      await Promise.all([loadOverview(), loadParticipantDetail(selectedId)]);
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
        addToast(err.message || 'Attendance failed', 'error');
      }
    }
  };

  const handleAllotRoom = async (e) => {
    e.preventDefault();
    if (!selectedId || !allocRoomId) return;
    setSavingRoom(true);
    try {
      const res = await apiRequest('/api/hospitality/allocate', {
        method: 'POST',
        body: {
          participantId: selectedId,
          roomId: allocRoomId,
          checkInStatus: 'Allocated',
          remarks: roomRemarks,
        },
      });
      addToast(`Room ${res.roomNumber} allotted successfully.`, 'success');
      await Promise.all([loadOverview(), loadParticipantDetail(selectedId)]);
    } catch (err) {
      addToast(err.message || 'Room allotment failed', 'error');
    } finally {
      setSavingRoom(false);
    }
  };

  const handleRoomCheckStatus = async (checkInStatus) => {
    if (!selectedId) return;
    try {
      await apiRequest(`/api/hospitality/allocations/${selectedId}/status`, {
        method: 'PATCH',
        body: { checkInStatus },
      });
      addToast(`Room status updated to ${checkInStatus}.`, 'success');
      await Promise.all([loadOverview(), loadParticipantDetail(selectedId)]);
    } catch (err) {
      addToast(err.message || 'Failed to update check-in status', 'error');
    }
  };

  const handleSaveArrival = async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    setSavingArrival(true);
    try {
      await apiRequest(`/api/participants/${selectedId}/arrival`, {
        method: 'PATCH',
        body: arrivalForm,
      });
      addToast('Participant arrival date, time & details saved.', 'success');
      await Promise.all([loadOverview(), loadParticipantDetail(selectedId)]);
    } catch (err) {
      addToast(err.message || 'Failed to save arrival details', 'error');
    } finally {
      setSavingArrival(false);
    }
  };

  const p = detail?.participant;
  const docs = detail?.documents || [];
  const docByType = (t) => docs.find((d) => d.docType === t);
  const vacantRoomsCount = rooms.filter((r) => r.vacant_beds > 0 && r.is_active).length;

  return (
    <div className="min-h-screen bg-parliament-canvas flex flex-col">
      {/* Formal Gold-Blue Header */}
      <header className="sticky top-0 z-30 shadow-md">
        <div className="gold-blue-frame text-white px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#10213A]/90 border border-[#C9A24D] flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5 text-[#F59E0B]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-formal font-bold text-base tracking-wide text-white">
                  BRYS DELEGATE AFFAIRS HUB
                </span>
                <span className="px-2.5 py-0.5 rounded bg-[#10213A]/90 border border-[#C9A24D]/70 text-[#F59E0B] text-[11px] font-semibold">
                  DELEGATE AFFAIRS TEAM
                </span>
              </div>
              <p className="text-xs text-slate-200">
                Bhartiya Rashtriya Yuva Sansad Winter Session (27–29 Dec 2026) • Officer:{' '}
                <strong>{user?.fullName}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#10213A]/90 border border-[#C9A24D]/60 rounded-lg px-2.5 py-1.5 text-xs">
              <Monitor className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span className="text-slate-300">Desk:</span>
              <select
                value={selectedDeskId}
                onChange={(e) => setSelectedDeskId(e.target.value)}
                className="font-semibold text-white bg-[#10213A] focus:outline-none cursor-pointer"
              >
                <option value="">Unassigned</option>
                {desks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                !isOnline
                  ? 'bg-red-700 text-white border-red-400'
                  : realtimeConnected
                    ? 'bg-[#0D9488] text-white border-teal-300/50'
                    : 'bg-amber-600 text-white border-amber-300/50'
              }`}
            >
              {!isOnline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {!isOnline ? 'Offline' : realtimeConnected ? 'Live Sync' : 'Connected'}
            </span>

            <button
              type="button"
              onClick={loadOverview}
              className="p-2 rounded-lg bg-[#10213A]/90 border border-[#C9A24D]/50 hover:bg-[#172F4D] text-white cursor-pointer"
              title="Refresh Dashboard"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10213A]/90 border border-[#C9A24D]/50 hover:bg-red-700 text-xs font-semibold cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
        <div className="h-1 w-full bg-[#C9A24D]" />
      </header>

      {(!isOnline || offlineQueue.length > 0) && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            {!isOnline
              ? 'Offline mode: queued attendance is pending sync.'
              : `${offlineQueue.length} offline attendance entry pending sync.`}
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={syncOfflineQueue}
              disabled={syncingQueue}
              className="px-3 py-1 rounded bg-[#10213A] text-white font-semibold"
            >
              {syncingQueue ? 'Syncing...' : 'Sync Now'}
            </button>
          )}
        </div>
      )}

      <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto space-y-5">
        {/* Interactive Live Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            ['Total Participants', stats?.totalRegistered ?? 0, ''],
            ['Verified / Approved', stats?.approvedParticipants ?? 0, 'Approved'],
            ['Pending Verification', stats?.pendingVerification ?? 0, 'Pending'],
            ['Day 1 Attendance', stats?.day1Attendance ?? 0, null],
            ['Day 2 Attendance', stats?.day2Attendance ?? 0, null],
            ['Vacant Rooms', vacantRoomsCount, null],
          ].map(([label, val, filterVal]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                if (filterVal !== null) setStatusFilter(filterVal);
              }}
              className={`text-left bg-white/95 rounded-xl gold-blue-card p-3.5 ${
                filterVal !== null ? 'interactive-card cursor-pointer' : ''
              } ${statusFilter === filterVal && filterVal !== null ? 'ring-2 ring-[#C9A24D]' : ''}`}
            >
              <div className="text-[11px] font-semibold text-slate-500">{label}</div>
              <div className="text-xl font-bold text-[#10213A] mt-1 font-formal">{val}</div>
            </button>
          ))}
        </div>

        {/* Main Split Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Interactive Participant Search & Directory */}
          <div className="lg:col-span-5 gold-blue-frame p-1 rounded-2xl shadow-md">
            <div className="bg-white rounded-xl overflow-hidden">
              <div className="p-3.5 border-b border-slate-200 space-y-3 bg-slate-50/90">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#10213A] uppercase flex items-center gap-1.5 font-formal">
                    <Users className="w-4 h-4 text-[#C9A24D]" />
                    Delegate Directory ({participants.length})
                  </span>
                </div>

                {/* Quick Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_FILTERS.map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => setStatusFilter(f.value)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                        statusFilter === f.value
                          ? 'bg-[#10213A] text-white border border-[#C9A24D]'
                          : 'bg-white text-slate-600 border border-slate-300 hover:border-[#C9A24D]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search by Name, BRYS2026 ID, or Mobile..."
                    className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                  />
                  {q && (
                    <button
                      type="button"
                      onClick={() => setQ('')}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
                {loadingList ? (
                  <div className="p-8 text-center text-xs text-slate-500">Loading participants...</div>
                ) : participants.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No participants match your search or filter.
                  </div>
                ) : (
                  participants.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left p-3 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        selectedId === item.id
                          ? 'bg-[#10213A]/8 border-l-4 border-[#C9A24D]'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.passportPhotoUrl ? (
                          <img
                            src={item.passportPhotoUrl}
                            alt={item.full_name}
                            className="w-10 h-10 rounded-full object-cover border border-[#C9A24D]/60 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#10213A] text-white flex items-center justify-center font-bold text-xs shrink-0 border border-[#C9A24D]">
                            {item.full_name?.charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#10213A] truncate">
                            {item.full_name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {item.registration_id} • {item.state}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {item.room_number ? `Room ${item.room_number}` : 'No room'} • D1:{' '}
                            {item.attendanceSummary?.day1}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={item.overall_status} />
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPrintParticipantId(item.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.stopPropagation();
                              setPrintParticipantId(item.id);
                            }
                          }}
                          title="Print A4 Sheet"
                          className="p-1.5 rounded border border-[#C9A24D]/70 bg-white hover:bg-amber-50 text-[#10213A]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right: Unified Operations Workspace */}
          <div className="lg:col-span-7 space-y-4">
            {!selectedId ? (
              <div className="bg-white/95 rounded-xl gold-blue-card p-10 text-center text-sm text-slate-600">
                Select a participant on the left to verify photo & Aadhaar, write remarks, mark
                attendance, and allot rooms.
              </div>
            ) : loadingDetail && !p ? (
              <div className="bg-white/95 rounded-xl gold-blue-card p-10 text-center text-sm text-slate-600">
                Loading participant workspace...
              </div>
            ) : p ? (
              <>
                {/* Participant Summary Card with Gold-Blue Border Accent */}
                <div className="gold-blue-frame p-1 rounded-2xl shadow-sm">
                  <div className="bg-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      {p.passportPhotoUrl ? (
                        <img
                          src={p.passportPhotoUrl}
                          alt={p.full_name}
                          className="w-16 h-20 rounded-lg object-cover border-2 border-[#C9A24D]"
                        />
                      ) : (
                        <div className="w-16 h-20 rounded-lg bg-[#10213A] text-white flex items-center justify-center text-2xl font-bold border-2 border-[#C9A24D]">
                          {p.full_name?.charAt(0)}
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded bg-[#10213A] text-white font-mono text-xs font-semibold border border-[#C9A24D]/70">
                            {p.registration_id}
                          </span>
                          <StatusBadge status={p.overall_status} />
                          {detail.roomAllocation && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold">
                              Room {detail.roomAllocation.room_number} ({detail.roomAllocation.check_in_status})
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-bold text-[#10213A] mt-1 font-formal">
                          {p.full_name}
                        </h2>
                        <p className="text-xs text-slate-600">
                          {p.gender} • {p.district}, {p.state} • Mobile: <strong>{p.mobile}</strong>
                          {p.aadhaar_masked ? ` • Aadhaar: ${p.aadhaar_masked}` : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPrintParticipantId(p.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-xs font-semibold border border-[#C9A24D]/70 cursor-pointer shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#F59E0B]" />
                      Print A4 Sheet
                    </button>
                  </div>
                </div>

                {/* 1. Verify Photo, Aadhaar & Remarks */}
                {can('VERIFICATION_MANAGE') && (
                  <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#10213A] font-formal">
                        <ShieldCheck className="w-4 h-4 text-[#0D9488]" />
                        1. Verify Photo, Aadhaar & Remarks
                      </div>
                      <StatusBadge status={p.identity_status} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <DocumentViewer
                        title="Passport Photograph"
                        doc={docByType('PASSPORT_PHOTO')}
                      />
                      <DocumentViewer
                        title="Aadhaar Document"
                        doc={docByType('AADHAAR_DOC')}
                      />
                    </div>

                    {docByType('SUPPORTING_DOC') && (
                      <DocumentViewer
                        title="Supporting Document"
                        doc={docByType('SUPPORTING_DOC')}
                      />
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      {[
                        ['photoMatched', 'Photo Verified / Matched'],
                        ['aadhaarVisuallyInspected', 'Aadhaar Verified'],
                        ['nameMatched', 'Name Matched'],
                        ['dobMatched', 'DOB Matched'],
                      ].map(([field, label]) => (
                        <label
                          key={field}
                          className="flex items-center gap-2 text-slate-800 cursor-pointer p-1.5 rounded hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={verifForm[field]}
                            onChange={(e) =>
                              setVerifForm((prev) => ({
                                ...prev,
                                [field]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300"
                          />
                          {label}
                        </label>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Verification Remarks
                      </label>
                      <textarea
                        rows={2}
                        value={verifForm.identityRemarks}
                        onChange={(e) =>
                          setVerifForm((prev) => ({
                            ...prev,
                            identityRemarks: e.target.value,
                          }))
                        }
                        placeholder="Write verification remarks..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={savingVerif}
                        onClick={() => handleVerifyDecision('Verified')}
                        className="px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Mark Photo & Aadhaar Verified
                      </button>
                      <button
                        type="button"
                        disabled={savingVerif}
                        onClick={() => handleVerifyDecision('Requires Review')}
                        className="px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Requires Review
                      </button>
                      <button
                        type="button"
                        disabled={savingVerif}
                        onClick={() => handleVerifyDecision('Rejected')}
                        className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* 2. Three-Day Attendance */}
                {can('ATTENDANCE_MARK') && (
                  <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#10213A] font-formal">
                      <CalendarCheck className="w-4 h-4 text-[#0D9488]" />
                      2. Mark Three-Day Attendance
                    </div>

                    <input
                      type="text"
                      value={attRemarks}
                      onChange={(e) => setAttRemarks(e.target.value)}
                      placeholder="Optional attendance remarks (e.g. late arrival note)..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {EVENT_DAYS.map((d) => {
                        const rec = (detail.attendance || []).find((a) => a.event_day === d.day);
                        return (
                          <div
                            key={d.day}
                            className={`rounded-lg border p-3 space-y-2 transition-all ${
                              rec
                                ? 'bg-teal-50/80 border-teal-300'
                                : 'bg-slate-50 border-slate-200 hover:border-[#C9A24D]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-[#10213A]">{d.title}</span>
                              <StatusBadge status={rec ? rec.status : 'Absent'} />
                            </div>
                            {rec ? (
                              <div className="text-[11px] text-teal-800 space-y-0.5">
                                <div className="font-bold flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {rec.status} ✓
                                </div>
                                <div>
                                  {new Date(rec.marked_at).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}{' '}
                                  • {rec.desk_name || 'Desk'}
                                </div>
                              </div>
                            ) : (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleMarkAttendance(d.day, 'Present')}
                                  className="flex-1 py-1.5 rounded bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Present
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMarkAttendance(d.day, 'Late')}
                                  className="px-2.5 py-1.5 rounded bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Late
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Accommodation — Room Allotment & Delegate Arrival */}
                {can('HOSPITALITY_MANAGE') && (
                  <div className="bg-white/95 rounded-xl gold-blue-card p-4 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#10213A] font-formal">
                        <Building2 className="w-4 h-4 text-[#C9A24D]" />
                        3. Accommodation (Room Details & Delegate Arrival)
                      </div>
                      {detail.roomAllocation && (
                        <StatusBadge status={detail.roomAllocation.check_in_status} />
                      )}
                    </div>

                    {/* Room Details Allotted by Super Admin */}
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase text-slate-600">
                        Room Allotment Details (Allotted by Super Admin)
                      </div>
                      {detail.roomAllocation ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-bold text-sm text-[#10213A]">
                              Room {detail.roomAllocation.room_number}
                              {detail.roomAllocation.building_or_wing
                                ? ` • ${detail.roomAllocation.building_or_wing}`
                                : ''}
                            </div>
                            <div className="text-slate-600">
                              Capacity: {detail.roomAllocation.capacity} • Status:{' '}
                              <strong>{detail.roomAllocation.check_in_status}</strong>
                              {detail.roomAllocation.remarks
                                ? ` • Remarks: ${detail.roomAllocation.remarks}`
                                : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {detail.roomAllocation.check_in_status !== 'Checked In' && (
                              <button
                                type="button"
                                onClick={() => handleRoomCheckStatus('Checked In')}
                                className="px-3 py-1.5 rounded bg-[#0D9488] text-white font-semibold cursor-pointer"
                              >
                                Mark Checked In
                              </button>
                            )}
                            {detail.roomAllocation.check_in_status === 'Checked In' && (
                              <button
                                type="button"
                                onClick={() => handleRoomCheckStatus('Checked Out')}
                                className="px-3 py-1.5 rounded bg-slate-700 text-white font-semibold cursor-pointer"
                              >
                                Mark Checked Out
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                          No room allotted yet by Super Admin. You can select an available room below
                          or wait for Super Admin room allocation.
                        </p>
                      )}

                      <form
                        onSubmit={handleAllotRoom}
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1"
                      >
                        <select
                          value={allocRoomId}
                          onChange={(e) => setAllocRoomId(e.target.value)}
                          required
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                        >
                          <option value="">Select Room No...</option>
                          {rooms
                            .filter(
                              (r) =>
                                r.is_active &&
                                (r.vacant_beds > 0 || r.id === detail.roomAllocation?.room_id) &&
                                (r.gender_restriction === 'Any' ||
                                  r.gender_restriction === detail.participant?.gender)
                            )
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                Room {r.room_number} ({r.building_or_wing || 'Main'}) —{' '}
                                {r.vacant_beds} vacant
                              </option>
                            ))}
                        </select>

                        <input
                          type="text"
                          value={roomRemarks}
                          onChange={(e) => setRoomRemarks(e.target.value)}
                          placeholder="Room allotment remarks..."
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                        />

                        <button
                          type="submit"
                          disabled={savingRoom || !allocRoomId}
                          className="px-4 py-2 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white font-semibold border border-[#C9A24D]/60 disabled:opacity-50 cursor-pointer"
                        >
                          {savingRoom
                            ? 'Saving...'
                            : detail.roomAllocation
                              ? 'Update Room Allotment'
                              : 'Allot Room'}
                        </button>
                      </form>
                    </div>

                    {/* Delegate Arrival Date, Time & Arrival Details */}
                    <form
                      onSubmit={handleSaveArrival}
                      className="p-3 rounded-lg bg-white border border-slate-200 space-y-3"
                    >
                      <div className="text-[11px] font-bold uppercase text-[#10213A]">
                        Set Delegate Arrival Date, Time & Details
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Arrival / Reporting Date
                          </label>
                          <input
                            type="date"
                            value={arrivalForm.reportingDate}
                            onChange={(e) =>
                              setArrivalForm((f) => ({ ...f, reportingDate: e.target.value }))
                            }
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Arrival Time
                          </label>
                          <input
                            type="time"
                            value={arrivalForm.reportingTime}
                            onChange={(e) =>
                              setArrivalForm((f) => ({ ...f, reportingTime: e.target.value }))
                            }
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                          />
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={arrivalForm.accommodationRequired}
                              onChange={(e) =>
                                setArrivalForm((f) => ({
                                  ...f,
                                  accommodationRequired: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300"
                            />
                            Accommodation Required
                          </label>
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={arrivalForm.arrivalInfo}
                            onChange={(e) =>
                              setArrivalForm((f) => ({ ...f, arrivalInfo: e.target.value }))
                            }
                            placeholder="Arrival details (e.g. Train/Flight No., Gate, Escort notes)..."
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={savingArrival}
                          className="px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {savingArrival ? 'Saving...' : 'Save Arrival & Time'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </main>

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start justify-between gap-2 p-3 rounded-lg shadow-lg border text-xs font-medium ${
              t.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : t.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-teal-50 border-teal-200 text-teal-900'
            }`}
          >
            <span>{t.message}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="font-bold">
              ×
            </button>
          </div>
        ))}
      </div>

      {printParticipantId && (
        <ParticipantPrintModal
          participantId={printParticipantId}
          onClose={() => setPrintParticipantId(null)}
        />
      )}
    </div>
  );
}
