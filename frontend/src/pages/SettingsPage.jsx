import { useCallback, useEffect, useState } from 'react';
import { Settings, ShieldAlert, Database, Monitor, Trash2, Save } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';

export function SettingsPage() {
  const { addToast } = useSync();
  const [inactivityMinutes, setInactivityMinutes] = useState(30);
  const [maxAttempts, setMaxAttempts] = useState(5);
  const [lockoutMinutes, setLockoutMinutes] = useState(15);
  const [retentionDays, setRetentionDays] = useState(30);
  const [desks, setDesks] = useState([]);
  const [newDesk, setNewDesk] = useState({ code: '', name: '', location: '' });

  const loadAll = useCallback(async () => {
    try {
      const [sRes, dRes] = await Promise.all([
        apiRequest('/api/settings'),
        apiRequest('/api/desks'),
      ]);
      const s = sRes.settings || {};
      if (s.session_inactivity_minutes?.minutes) {
        setInactivityMinutes(s.session_inactivity_minutes.minutes);
      }
      if (s.login_security) {
        setMaxAttempts(s.login_security.maxAttempts || 5);
        setLockoutMinutes(s.login_security.lockoutMinutes || 15);
      }
      if (s.aadhaar_retention_days?.days) {
        setRetentionDays(s.aadhaar_retention_days.days);
      }
      setDesks(dRes.desks || []);
    } catch (err) {
      addToast(err.message || 'Failed to load settings', 'error');
    }
  }, [addToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const saveSecuritySettings = async (e) => {
    e.preventDefault();
    try {
      await Promise.all([
        apiRequest('/api/settings/session_inactivity_minutes', {
          method: 'PUT',
          body: { value: { minutes: Number(inactivityMinutes) } },
        }),
        apiRequest('/api/settings/login_security', {
          method: 'PUT',
          body: {
            value: {
              maxAttempts: Number(maxAttempts),
              lockoutMinutes: Number(lockoutMinutes),
            },
          },
        }),
        apiRequest('/api/settings/aadhaar_retention_days', {
          method: 'PUT',
          body: { value: { days: Number(retentionDays) } },
        }),
      ]);
      addToast('Security & retention settings updated.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to update settings', 'error');
    }
  };

  const handleAddDesk = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/desks', {
        method: 'POST',
        body: { ...newDesk, isActive: true },
      });
      addToast(`Desk ${newDesk.name} created.`, 'success');
      setNewDesk({ code: '', name: '', location: '' });
      loadAll();
    } catch (err) {
      addToast(err.message || 'Failed to create desk', 'error');
    }
  };

  const handlePurgeAadhaar = async (forceAll) => {
    const msg = forceAll
      ? 'Securely delete ALL stored Aadhaar documents and encrypted Aadhaar numbers from storage?'
      : `Purge Aadhaar documents and numbers older than ${retentionDays} days?`;
    if (!window.confirm(msg)) return;
    try {
      const res = await apiRequest('/api/settings/retention/purge-aadhaar', {
        method: 'POST',
        body: { forceAll },
      });
      addToast(
        `Purged ${res.purgedDocuments} document(s) and ${res.purgedEncryptedNumbers} encrypted number(s).`,
        'success'
      );
    } catch (err) {
      addToast(err.message || 'Purge failed', 'error');
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#10213A]">System Settings, Desks & Data Protection</h2>
        <p className="text-xs text-slate-500">
          Super Admin configuration for authentication timeouts, registration desks, backups, and
          Aadhaar data retention
        </p>
      </div>

      {/* Security & Retention Settings */}
      <form
        onSubmit={saveSecuritySettings}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
          <Settings className="w-4 h-4 text-[#F59E0B]" />
          Session Timeout, Lockout & Data Retention Policy
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Auto-Logout Inactivity (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={240}
              value={inactivityMinutes}
              onChange={(e) => setInactivityMinutes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Max Failed Login Attempts
            </label>
            <input
              type="number"
              min={3}
              max={20}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Lockout Duration (minutes)
            </label>
            <input
              type="number"
              min={1}
              max={120}
              value={lockoutMinutes}
              onChange={(e) => setLockoutMinutes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Aadhaar Retention Window (days)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold hover:bg-[#172F4D]"
          >
            <Save className="w-3.5 h-3.5" />
            Save Security Settings
          </button>
        </div>
      </form>

      {/* Registration Desk Management */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
          <Monitor className="w-4 h-4 text-[#0D9488]" />
          Registration Desk Management
        </div>

        <form onSubmit={handleAddDesk} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            required
            placeholder="Code (e.g. DESK-04)"
            value={newDesk.code}
            onChange={(e) => setNewDesk({ ...newDesk, code: e.target.value })}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="Desk Name (e.g. Desk 04)"
            value={newDesk.name}
            onChange={(e) => setNewDesk({ ...newDesk, name: e.target.value })}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Location"
            value={newDesk.location}
            onChange={(e) => setNewDesk({ ...newDesk, location: e.target.value })}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
          >
            Add Registration Desk
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {desks.map((d) => (
            <div key={d.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-[#10213A]">
                {d.name} <span className="font-mono text-slate-500">({d.code})</span>
              </div>
              <div className="text-slate-600 mt-0.5">{d.location || 'Main Venue'}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Backup & Aadhaar Purge */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
            <Database className="w-4 h-4 text-[#0D9488]" />
            Database Backup Snapshot
          </div>
          <p className="text-xs text-slate-600">
            Download an instant JSON snapshot of participants, verifications, attendance, desks, and
            hospitality allocations (excludes passwords and encrypted Aadhaar).
          </p>
          <a
            href="/api/settings/backup"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold"
          >
            Download Database Backup (.json)
          </a>
        </div>

        <div className="bg-white rounded-xl border border-red-200 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-red-800">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            Aadhaar Data Retention & Secure Purge
          </div>
          <p className="text-xs text-slate-600">
            Securely delete Aadhaar document files from private storage and wipe encrypted Aadhaar
            numbers once verification is complete or post-event.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handlePurgeAadhaar(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Purge Expired ({retentionDays}d+)
            </button>
            <button
              type="button"
              onClick={() => handlePurgeAadhaar(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Post-Event Purge All Aadhaar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
