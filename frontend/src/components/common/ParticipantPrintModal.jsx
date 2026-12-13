import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Landmark } from 'lucide-react';
import { apiRequest } from '../../api/client.js';

export function ParticipantPrintModal({ participantId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!participantId) return;
    document.body.classList.add('printing-a4-modal');
    setLoading(true);
    setError('');

    apiRequest(`/api/participants/${participantId}`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message || 'Failed to load delegate details'))
      .finally(() => setLoading(false));

    return () => {
      document.body.classList.remove('printing-a4-modal');
    };
  }, [participantId]);

  if (!participantId) return null;

  const p = data?.participant;
  const v = data?.verification || {};
  const room = data?.roomAllocation;

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div className="a4-print-portal fixed inset-0 z-50 bg-slate-900/75 overflow-y-auto p-4 sm:p-6 flex flex-col items-center">
      {/* Screen-only Action Toolbar */}
      <div className="no-print w-full max-w-[210mm] mb-3 bg-[#10213A] text-white px-4 py-3 rounded-xl border border-[#C9A24D] flex items-center justify-between gap-3 shadow-lg">
        <div>
          <div className="text-sm font-bold font-formal">
            A4 Delegate Information Sheet Preview
          </div>
          <div className="text-[11px] text-amber-100/85">
            Formatted for A4 Portrait Sheet (210mm × 297mm)
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || !p}
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            Print A4 Sheet
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>
      </div>

      {/* A4 Sheet Content — Delegate Details Only */}
      <div className="a4-sheet rounded-lg shadow-2xl border border-slate-200 border-t-4 border-t-[#C9A24D] p-5 sm:p-7 text-[11px] leading-relaxed">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500">
            Preparing A4 delegate information sheet...
          </div>
        ) : error || !p ? (
          <div className="py-12 text-center text-sm text-red-700">
            {error || 'Delegate details could not be loaded.'}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Official Parliamentary Header */}
            <div className="border-b-2 border-[#10213A] pb-3.5 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-[#10213A] text-[#F5C96B] flex items-center justify-center border border-[#C9A24D] shrink-0 shadow-sm">
                  <Landmark className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#9A6E1D]">
                    Bhartiya Rashtriya Yuva Sansad
                  </div>
                  <h1 className="text-lg font-semibold leading-tight text-[#10213A] font-formal">
                    Delegate Information Sheet
                  </h1>
                  <div className="text-[10px] font-medium text-slate-600">
                    Winter Session 2026 <span className="px-1 text-[#C9A24D]">|</span> 27–29 December
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="px-2.5 py-1.5 rounded-md bg-[#10213A] text-white font-mono text-xs font-bold inline-block">
                  {p.registration_id}
                </div>
                <div className="mt-1.5">
                  <span className="inline-flex rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-teal-800">
                    {p.overall_status}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 1: Delegate Identity & Photo */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-[#10213A] text-white px-3 py-1.5 font-semibold text-[10px] uppercase tracking-[0.1em] border-l-4 border-[#C9A24D]">
                1. Delegate Personal Information
              </div>
              <div className="p-3 flex items-start gap-4 bg-white">
                {p.passportPhotoUrl ? (
                  <img
                    src={p.passportPhotoUrl}
                    alt={p.full_name}
                    className="w-28 h-32 rounded object-cover border-2 border-[#10213A] shrink-0"
                  />
                ) : (
                  <div className="w-28 h-32 rounded bg-slate-200 border border-slate-400 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                    No Photo
                  </div>
                )}

                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
                  <div className="col-span-2 sm:col-span-3 border-b border-slate-200 pb-2">
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Full Name
                    </div>
                    <div className="text-base font-bold text-[#10213A] font-formal">
                      {p.full_name}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      BRYS Registration ID
                    </div>
                    <div className="font-mono font-semibold">{p.registration_id}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Registration Category
                    </div>
                    <div className="font-semibold">{p.registration_category}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">Gender</div>
                    <div className="font-semibold">{p.gender}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Date of Birth / Age
                    </div>
                    <div className="font-semibold">
                      {p.date_of_birth
                        ? `${String(p.date_of_birth).slice(0, 10)} (${p.age ?? '-'} yrs)`
                        : 'Not provided'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Mobile Number
                    </div>
                    <div className="font-semibold">{p.mobile}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Email Address
                    </div>
                    <div className="font-semibold break-all">{p.email || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">State</div>
                    <div className="font-semibold">{p.state}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      District
                    </div>
                    <div className="font-semibold">{p.district}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500 font-semibold">
                      Aadhaar (Masked)
                    </div>
                    <div className="font-mono font-semibold">
                      {p.aadhaar_masked || 'Not collected'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Verification & Remarks */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-[#10213A] text-white px-3 py-1.5 font-semibold text-[10px] uppercase tracking-[0.1em] border-l-4 border-[#C9A24D] flex justify-between">
                <span>2. Photo, Aadhaar & Verification Status</span>
                <span>Status: {p.identity_status}</span>
              </div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  ['Photo Verified', v.photo_matched],
                  ['Aadhaar Verified', v.aadhaar_visually_inspected],
                  ['Name Matched', v.name_matched],
                  ['DOB Matched', v.dob_matched],
                ].map(([lbl, ok]) => (
                  <div key={lbl} className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-[9px] text-slate-500 uppercase">{lbl}</div>
                    <div className={`font-bold ${ok ? 'text-[#0D9488]' : 'text-slate-600'}`}>
                      {ok ? 'YES ✓' : 'NO'}
                    </div>
                  </div>
                ))}
                <div className="col-span-2">
                  <span className="text-[9px] text-slate-500 uppercase block">Verified By</span>
                  <span className="font-semibold">
                    {v.identity_verified_by_name || 'Pending'}
                    {v.identity_verified_at
                      ? ` (${new Date(v.identity_verified_at).toLocaleString()})`
                      : ''}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Verification Remarks
                  </span>
                  <span className="font-medium text-slate-800">
                    {v.identity_remarks || 'No remarks recorded'}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 3: Accommodation, Room & Arrival Details */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-[#10213A] text-white px-3 py-1.5 font-semibold text-[10px] uppercase tracking-[0.1em] border-l-4 border-[#C9A24D]">
                3. Accommodation, Room Allotment & Arrival Details
              </div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Accommodation Required
                  </span>
                  <span className="font-semibold">{p.accommodation_required ? 'Yes' : 'No'}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Allotted Room Number & Wing
                  </span>
                  <span className="font-semibold">
                    {room
                      ? `Room ${room.room_number}${room.building_or_wing ? ` (${room.building_or_wing})` : ''}`
                      : 'Not Allotted Yet'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Room Check-In Status
                  </span>
                  <span className="font-semibold">{room ? room.check_in_status : '—'}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Arrival / Reporting Date
                  </span>
                  <span className="font-semibold">
                    {p.reporting_date ? String(p.reporting_date).slice(0, 10) : 'Not recorded'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Arrival / Reporting Time
                  </span>
                  <span className="font-semibold">{p.reporting_time || 'Not recorded'}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 uppercase block">Room Remarks</span>
                  <span className="font-semibold">{room?.remarks || '—'}</span>
                </div>
                <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-100">
                  <span className="text-[9px] text-slate-500 uppercase block">
                    Arrival Information / Notes
                  </span>
                  <span className="font-medium">{p.arrival_info || '—'}</span>
                </div>
                <div className="col-span-2 sm:col-span-3 grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-[9px] text-slate-500 uppercase block">
                      Special Requirements
                    </span>
                    <span className="font-medium">{p.special_requirements || 'None'}</span>
                  </div>
                  <div>
                    <span className="text-[9px] text-slate-500 uppercase block">Admin Remarks</span>
                    <span className="font-medium">{p.admin_remarks || 'None'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 mt-2 border-t border-slate-200 flex items-end justify-between gap-6 text-[9px] text-slate-600">
              <div>
                <div className="h-7 w-48 max-w-full border-b border-dashed border-slate-400 mb-1" />
                <div className="font-semibold uppercase tracking-wide">Delegate acknowledgement</div>
              </div>
              <div className="text-right">
                <div className="font-semibold text-[#10213A]">BRYS Delegate Affairs Hub</div>
                <div>Generated {new Date().toLocaleDateString()}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
