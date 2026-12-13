import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Pencil,
  ShieldAlert,
  AlertTriangle,
  Clock,
  Upload,
  Printer,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { DocumentViewer } from '../components/common/DocumentViewer.jsx';
import { ParticipantPrintModal } from '../components/common/ParticipantPrintModal.jsx';

const TABS = [
  { id: 'personal', label: 'Personal Details' },
  { id: 'documents', label: 'Documents & File Upload' },
  { id: 'verification', label: 'Photo & Aadhaar Verification' },
  { id: 'event', label: 'Accommodation & Event' },
  { id: 'attendance', label: 'Attendance' },
];

const EVENT_DAYS = [
  { day: 1, title: 'DAY 1 – 27 DECEMBER 2026', shortDate: '27 December' },
  { day: 2, title: 'DAY 2 – 28 DECEMBER 2026', shortDate: '28 December' },
  { day: 3, title: 'DAY 3 – 29 DECEMBER 2026', shortDate: '29 December' },
];

export function ParticipantProfilePage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const { isOnline, addToast, queueAttendanceOffline, subscribe } = useSync();

  const [activeTab, setActiveTab] = useState('personal');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revealedAadhaar, setRevealedAadhaar] = useState('');

  // File upload state
  const [uploadDocType, setUploadDocType] = useState('PASSPORT_PHOTO');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const uploadInputRef = useRef(null);

  // Verification form state
  const [idForm, setIdForm] = useState({
    nameMatched: false,
    photoMatched: false,
    dobMatched: false,
    aadhaarVisuallyInspected: false,
    identityStatus: 'Pending',
    identityRemarks: '',
  });
  const [savingVerif, setSavingVerif] = useState(false);

  // Attendance correction modal
  const [correctModal, setCorrectModal] = useState(null);
  const [correctStatus, setCorrectStatus] = useState('Present');
  const [correctReason, setCorrectReason] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/participants/${id}`);
      setData(res);
      const v = res.verification || {};
      setIdForm({
        nameMatched: Boolean(v.name_matched),
        photoMatched: Boolean(v.photo_matched),
        dobMatched: Boolean(v.dob_matched),
        aadhaarVisuallyInspected: Boolean(v.aadhaar_visually_inspected),
        identityStatus: v.identity_status || 'Pending',
        identityRemarks: v.identity_remarks || '',
      });
    } catch (err) {
      addToast(err.message || 'Failed to load participant profile', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, addToast]);

  useEffect(() => {
    loadProfile();
    const unsub = subscribe((ev) => {
      if (!ev?.payload?.participantId || ev.payload.participantId === id) {
        loadProfile();
      }
    });
    return unsub;
  }, [loadProfile, subscribe, id]);

  const handleRevealAadhaar = async () => {
    try {
      const res = await apiRequest(`/api/participants/${id}/aadhaar-reveal`, {
        method: 'POST',
      });
      setRevealedAadhaar(res.aadhaarNumber);
      addToast('Aadhaar view logged in audit trail.', 'info');
    } catch (err) {
      addToast(err.message || 'Cannot reveal Aadhaar', 'error');
    }
  };

  const handleUploadDocument = async (e) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('docType', uploadDocType);
      fd.append('file', uploadFile);
      await apiRequest(`/api/participants/${id}/documents`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      addToast('File uploaded to private storage.', 'success');
      setUploadFile(null);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      await loadProfile();
    } catch (err) {
      addToast(err.message || 'Upload failed', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const submitIdentityVerification = async (statusOverride) => {
    setSavingVerif(true);
    try {
      await apiRequest(`/api/verification/${id}/identity`, {
        method: 'POST',
        body: {
          ...idForm,
          identityStatus: statusOverride || idForm.identityStatus,
        },
      });
      addToast('Photo & Aadhaar verification saved.', 'success');
      loadProfile();
    } catch (err) {
      addToast(err.message || 'Failed to update verification', 'error');
    } finally {
      setSavingVerif(false);
    }
  };

  const handleMarkAttendance = async (day, status = 'Present') => {
    const payload = {
      participantId: id,
      eventDay: day,
      status,
      deskId: user?.assignedDeskId || null,
    };

    if (!isOnline) {
      queueAttendanceOffline(payload);
      return;
    }

    try {
      await apiRequest('/api/attendance/mark', {
        method: 'POST',
        body: payload,
      });
      addToast(`Day ${day} attendance marked ${status}!`, 'success');
      loadProfile();
    } catch (err) {
      if (err.isNetworkError) {
        queueAttendanceOffline(payload);
      } else if (err.status === 409 && err.data?.existingRecord) {
        const ex = err.data.existingRecord;
        addToast(
          `ALREADY MARKED ${ex.status.toUpperCase()} at ${new Date(ex.markedAt).toLocaleTimeString()} (${ex.deskName})`,
          'warning'
        );
      } else {
        addToast(err.message || 'Failed to mark attendance', 'error');
      }
    }
  };

  const handleCorrectAttendance = async (e) => {
    e.preventDefault();
    if (!correctModal) return;
    try {
      await apiRequest(
        `/api/attendance/${id}/day/${correctModal.day}/correct`,
        {
          method: 'PATCH',
          body: { status: correctStatus, reason: correctReason },
        }
      );
      addToast(`Day ${correctModal.day} attendance updated with audit reason.`, 'success');
      setCorrectModal(null);
      setCorrectReason('');
      loadProfile();
    } catch (err) {
      addToast(err.message || 'Correction failed', 'error');
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading profile...</div>;
  }

  if (!data?.participant) {
    return (
      <div className="p-6 bg-white rounded-xl border border-slate-200 text-center text-sm text-slate-600">
        Participant not found.
      </div>
    );
  }

  const p = data.participant;
  const v = data.verification || {};
  const docs = data.documents || [];
  const docByType = (t) => docs.find((d) => d.docType === t);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/participants"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#10213A]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Directory
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrint(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-xs font-semibold border border-[#C9A24D]/70 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#F59E0B]" />
            Print A4 Sheet
          </button>
          {can('PARTICIPANTS_CREATE_EDIT') && (
            <Link
              to={`/participants/${p.id}/edit`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Participant
            </Link>
          )}
        </div>
      </div>

      {/* PROFILE HEADER */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          {p.passportPhotoUrl ? (
            <img
              src={p.passportPhotoUrl}
              alt={p.full_name}
              className="w-24 h-28 rounded-lg object-cover border-2 border-[#10213A] shrink-0"
            />
          ) : (
            <div className="w-24 h-28 rounded-lg bg-[#10213A] text-white flex items-center justify-center text-3xl font-bold shrink-0">
              {p.full_name?.charAt(0)?.toUpperCase()}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-[#10213A] text-white font-mono text-xs font-semibold">
                {p.registration_id}
              </span>
              <StatusBadge status={p.overall_status} />
              <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                {p.registration_category}
              </span>
            </div>
            <h2 className="text-xl font-bold text-[#10213A]">{p.full_name}</h2>
            <p className="text-xs text-slate-600">
              {p.district}, {p.state} • Mobile: <strong>{p.mobile}</strong>
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span>
                Photo & Aadhaar: <StatusBadge status={p.identity_status} />
              </span>
              {data.roomAllocation && (
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                  Room {data.roomAllocation.room_number} ({data.roomAllocation.check_in_status})
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                activeTab === t.id
                  ? 'border-[#10213A] text-[#10213A] bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {/* TAB 1: PERSONAL DETAILS */}
          {activeTab === 'personal' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              {[
                ['Full Name', p.full_name],
                ['BRYS Registration ID', p.registration_id],
                [
                  'Date of Birth / Age',
                  p.date_of_birth
                    ? `${String(p.date_of_birth).slice(0, 10)} (${p.age ?? '-'} yrs)`
                    : 'Not provided',
                ],
                ['Gender', p.gender],
                ['Mobile Number', p.mobile],
                ['Email Address', p.email || 'Not provided'],
                ['State', p.state],
                ['District', p.district],
              ].map(([label, val]) => (
                <div key={label} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">{label}</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{val}</div>
                </div>
              ))}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500 uppercase">
                  Aadhaar (Masked by Default)
                </div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="font-mono font-semibold text-slate-900">
                    {revealedAadhaar || p.aadhaar_masked || 'Not collected'}
                  </span>
                  {p.has_aadhaar_number &&
                    can('VERIFICATION_MANAGE') &&
                    !revealedAadhaar && (
                      <button
                        type="button"
                        onClick={handleRevealAadhaar}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-300 text-[11px] font-medium hover:bg-slate-100"
                      >
                        <Eye className="w-3 h-3" />
                        Reveal
                      </button>
                    )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DOCUMENTS & FILE UPLOAD */}
          {activeTab === 'documents' && (
            <div className="space-y-5">
              {can('PARTICIPANTS_UPLOAD_DOCS') && (
                <form
                  onSubmit={handleUploadDocument}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-end gap-3"
                >
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Type
                    </label>
                    <select
                      value={uploadDocType}
                      onChange={(e) => setUploadDocType(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="PASSPORT_PHOTO">Passport-size Photograph</option>
                      <option value="AADHAAR_DOC">Aadhaar Document</option>
                      <option value="SUPPORTING_DOC">Supporting File / ID Document</option>
                    </select>
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Select File (JPG, PNG, WEBP, or PDF, max 5 MB)
                    </label>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      required
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="block w-full cursor-pointer text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-[#10213A] file:px-3 file:py-2 file:font-semibold file:text-white hover:file:bg-[#172F4D]"
                    />
                    {uploadFile && (
                      <p className="mt-1.5 truncate text-[11px] text-slate-600" title={uploadFile.name}>
                        Selected: {uploadFile.name}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={uploadingFile || !uploadFile}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingFile ? 'Uploading...' : 'Upload File'}
                  </button>
                </form>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  Documents are stored in private buckets and served via authenticated, time-limited
                  URLs.
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <DocumentViewer
                  title="Passport-size Photograph"
                  doc={docByType('PASSPORT_PHOTO')}
                />
                <DocumentViewer
                  title="Aadhaar Document"
                  doc={docByType('AADHAAR_DOC')}
                />
                <DocumentViewer
                  title="Supporting File / ID Document"
                  doc={docByType('SUPPORTING_DOC')}
                />
              </div>
            </div>
          )}

          {/* TAB 3: PHOTO & AADHAAR VERIFICATION */}
          {activeTab === 'verification' && (
            <div className="space-y-6">
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>UIDAI & Verification Compliance Notice:</strong> Visual inspection of an
                uploaded Aadhaar image verifies legibility and participant consistency only — it
                does NOT establish cryptographic authenticity. Unauthorised Aadhaar database lookups
                or OTP checks are strictly prohibited.
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-4 max-w-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-sm font-bold text-[#10213A]">
                    Photo, Aadhaar & Identity Verification
                  </h4>
                  <StatusBadge status={p.identity_status} />
                </div>

                <div className="space-y-2 text-xs">
                  {[
                    ['photoMatched', 'Passport photograph verified / matched with participant'],
                    ['aadhaarVisuallyInspected', 'Aadhaar document visually inspected & verified'],
                    ['nameMatched', 'Name matched with registration record'],
                    ['dobMatched', 'Date of birth matched'],
                  ].map(([field, label]) => (
                    <label key={field} className="flex items-center gap-2 text-slate-800">
                      <input
                        type="checkbox"
                        disabled={!can('VERIFICATION_MANAGE')}
                        checked={idForm[field]}
                        onChange={(e) =>
                          setIdForm((prev) => ({ ...prev, [field]: e.target.checked }))
                        }
                        className="rounded border-slate-300"
                      />
                      {label}
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Verification Status
                    </label>
                    <select
                      disabled={!can('VERIFICATION_MANAGE')}
                      value={idForm.identityStatus}
                      onChange={(e) =>
                        setIdForm((prev) => ({ ...prev, identityStatus: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Verified">Verified</option>
                      <option value="Mismatch">Mismatch</option>
                      <option value="Rejected">Rejected</option>
                      <option value="Requires Review">Requires Review</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Verified By / Timestamp
                    </label>
                    <div className="text-xs text-slate-600 py-1.5">
                      {v.identity_verified_by_name
                        ? `${v.identity_verified_by_name} (${new Date(v.identity_verified_at).toLocaleString()})`
                        : 'Not yet verified'}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Verification Remarks
                  </label>
                  <textarea
                    rows={3}
                    disabled={!can('VERIFICATION_MANAGE')}
                    value={idForm.identityRemarks}
                    onChange={(e) =>
                      setIdForm((prev) => ({ ...prev, identityRemarks: e.target.value }))
                    }
                    placeholder="Write remarks regarding photo, Aadhaar, or verification..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                {can('VERIFICATION_MANAGE') && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingVerif}
                      onClick={() => submitIdentityVerification('Verified')}
                      className="px-3 py-1.5 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                    >
                      Mark Photo & Aadhaar Verified
                    </button>
                    <button
                      type="button"
                      disabled={savingVerif}
                      onClick={() => submitIdentityVerification('Rejected')}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={savingVerif}
                      onClick={() => submitIdentityVerification()}
                      className="px-3 py-1.5 rounded-lg bg-[#10213A] text-white text-xs font-semibold"
                    >
                      Save Status & Remarks
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ACCOMMODATION & EVENT */}
          {activeTab === 'event' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              {[
                ['Accommodation Required', p.accommodation_required ? 'Yes' : 'No'],
                [
                  'Assigned Room Number',
                  data.roomAllocation
                    ? `${data.roomAllocation.room_number} (${data.roomAllocation.check_in_status})`
                    : 'Not allocated',
                ],
                [
                  'Reporting Date / Time',
                  p.reporting_date
                    ? `${String(p.reporting_date).slice(0, 10)} ${p.reporting_time || ''}`
                    : 'Not specified',
                ],
                ['Arrival Information', p.arrival_info || 'Not specified'],
                ['Special Requirements', p.special_requirements || 'None'],
                ['Admin Remarks', p.admin_remarks || 'None'],
              ].map(([label, val]) => (
                <div key={label} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">{label}</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{val}</div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: ATTENDANCE */}
          {activeTab === 'attendance' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {EVENT_DAYS.map((d) => {
                  const rec = (data.attendance || []).find((a) => a.event_day === d.day);
                  const isPresentLike = rec && ['Present', 'Late'].includes(rec.status);
                  return (
                    <div
                      key={d.day}
                      className={`rounded-xl border p-4 space-y-3 ${
                        isPresentLike
                          ? 'bg-teal-50/60 border-teal-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#10213A]">{d.title}</span>
                        <StatusBadge status={rec ? rec.status : 'Absent'} />
                      </div>

                      {rec ? (
                        <div className="space-y-2">
                          <div className="text-sm font-bold text-[#0D9488] flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            {rec.status.toUpperCase()} ✓
                          </div>
                          <div className="text-xs text-slate-600">
                            {d.shortDate} |{' '}
                            {new Date(rec.marked_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            | {rec.desk_name || 'Registration Desk'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Marked by: {rec.volunteer_name || 'Staff'}
                          </div>
                          {rec.correction_reason && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                              Corrected: {rec.correction_reason}
                            </div>
                          )}
                          {can('ATTENDANCE_CORRECT') && (
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectModal({ day: d.day, current: rec.status });
                                setCorrectStatus(rec.status);
                              }}
                              className="text-xs font-medium text-[#10213A] underline"
                            >
                              Correct Attendance (Admin)
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {can('ATTENDANCE_MARK') ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleMarkAttendance(d.day, 'Present')}
                                className="flex-1 px-3 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                              >
                                MARK PRESENT
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMarkAttendance(d.day, 'Late')}
                                className="px-3 py-2 rounded-lg bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-semibold"
                              >
                                Late
                              </button>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500">Not marked yet</p>
                          )}
                          {can('ATTENDANCE_CORRECT') && (
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectModal({ day: d.day, current: 'Absent' });
                                setCorrectStatus('Excused');
                              }}
                              className="text-xs text-slate-600 underline"
                            >
                              Mark Excused / Correct
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {(data.attendanceHistory || []).length > 0 && (
                <div className="border-t border-slate-200 pt-4">
                  <h4 className="text-xs font-bold text-[#10213A] uppercase mb-2">
                    Attendance Correction Audit Trail
                  </h4>
                  <div className="space-y-2">
                    {data.attendanceHistory.map((h) => (
                      <div
                        key={h.id}
                        className="text-xs p-2.5 rounded bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2"
                      >
                        <span>
                          <strong>Day {h.event_day}:</strong> {h.previous_status} →{' '}
                          <strong>{h.new_status}</strong> — <em>{h.reason}</em>
                        </span>
                        <span className="text-slate-500">
                          By {h.changed_by_name} • {new Date(h.changed_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Attendance Correction Modal */}
      {correctModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCorrectAttendance}
            className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center gap-2 text-[#10213A] font-bold">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B]" />
              Correct Day {correctModal.day} Attendance
            </div>
            <p className="text-xs text-slate-600">
              Previous status: <strong>{correctModal.current}</strong>. Existing attendance
              entries are never silently overwritten; a reason is permanently recorded.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Attendance Status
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
                placeholder="Explain why attendance is being corrected..."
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
                Record Correction
              </button>
            </div>
          </form>
        </div>
      )}

      {showPrint && (
        <ParticipantPrintModal
          participantId={p.id}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
  );
}
