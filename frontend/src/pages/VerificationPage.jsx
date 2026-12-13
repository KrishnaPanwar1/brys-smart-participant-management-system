import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ExternalLink, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

export function VerificationPage({ mode = 'identity' }) {
  const { addToast, subscribe } = useSync();
  const [items, setItems] = useState([]);
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      const res = await apiRequest(`/api/verification/queue?${params.toString()}`);
      setItems(res.items || []);
      setNotice(res.uidaiComplianceNotice || '');
    } catch (err) {
      addToast(err.message || 'Failed to load verification queue', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, addToast]);

  useEffect(() => {
    loadQueue();
    const unsub = subscribe(() => loadQueue());
    return unsub;
  }, [loadQueue, subscribe]);

  const handleQuickDecision = async (participantId, decisionStatus) => {
    setSaving(true);
    try {
      await apiRequest(`/api/verification/${participantId}/identity`, {
        method: 'POST',
        body: {
          nameMatched: decisionStatus === 'Verified',
          photoMatched: decisionStatus === 'Verified',
          dobMatched: decisionStatus === 'Verified',
          aadhaarVisuallyInspected: true,
          identityStatus: decisionStatus,
          identityRemarks: remarks,
        },
      });
      addToast(`Updated verification status to ${decisionStatus}`, 'success');
      setSelected(null);
      setRemarks('');
      loadQueue();
    } catch (err) {
      addToast(err.message || 'Failed to save verification', 'error');
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'aadhaar' ? 'Aadhaar Document Review' : 'Photo & Identity Verification Queue';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#10213A]">{title}</h2>
          <p className="text-xs text-slate-500">
            Review passport photographs and Aadhaar documents, verify identity, and record remarks
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Pending & Review Queue</option>
            <option value="Verified">Verified</option>
            <option value="Mismatch">Mismatch</option>
            <option value="Rejected">Rejected</option>
            <option value="Requires Review">Requires Review</option>
          </select>
          <button
            type="button"
            onClick={loadQueue}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>UIDAI Compliance:</strong> {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#10213A] text-white uppercase text-[11px]">
                  <th className="px-3 py-2.5">BRYS ID</th>
                  <th className="px-3 py-2.5">Participant</th>
                  <th className="px-3 py-2.5">State</th>
                  <th className="px-3 py-2.5">Verification Status</th>
                  <th className="px-3 py-2.5 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Loading verification queue...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No participants in this queue.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setSelected(item);
                        setRemarks(item.identity_remarks || '');
                      }}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        selected?.id === item.id ? 'bg-slate-100' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-[#10213A]">
                        {item.registration_id}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{item.full_name}</div>
                        <div className="text-[11px] text-slate-500">{item.mobile}</div>
                      </td>
                      <td className="px-3 py-2.5">{item.state}</td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={item.identity_status} />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Link
                          to={`/participants/${item.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[#0D9488] font-medium hover:underline"
                        >
                          Full Profile <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          {!selected ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <ShieldCheck className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              Select a participant from the queue to inspect photo & Aadhaar and verify.
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 pb-3">
                <div className="text-xs font-mono text-slate-500">{selected.registration_id}</div>
                <h3 className="text-base font-bold text-[#10213A]">{selected.full_name}</h3>
                <p className="text-xs text-slate-600">
                  {selected.district}, {selected.state}
                </p>
                {selected.aadhaar_masked && (
                  <p className="text-xs font-mono text-slate-700 mt-1">
                    Aadhaar: {selected.aadhaar_masked}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">Passport Photo</div>
                  {selected.photoUrl ? (
                    <img
                      src={selected.photoUrl}
                      alt="Passport"
                      className="w-full h-36 object-contain rounded border border-slate-200 bg-slate-50"
                    />
                  ) : (
                    <p className="text-xs text-slate-400 italic">None</p>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">Aadhaar Document</div>
                  {selected.aadhaarDocUrl ? (
                    <img
                      src={selected.aadhaarDocUrl}
                      alt="Aadhaar Document"
                      className="w-full h-36 object-contain rounded border border-slate-200 bg-slate-50"
                    />
                  ) : (
                    <p className="text-xs text-slate-400 italic">None</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Verification Remarks
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Record inspection remarks..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleQuickDecision(selected.id, 'Verified')}
                  className="py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Verify Photo & Aadhaar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleQuickDecision(selected.id, 'Rejected')}
                  className="py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleQuickDecision(selected.id, 'Mismatch')}
                  className="py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                >
                  Mark Mismatch
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleQuickDecision(selected.id, 'Requires Review')}
                  className="py-2 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Requires Review
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
