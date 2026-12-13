import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Shield, LockOpen, UserX, UserCheck } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

const ROLE_OPTIONS = [
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'DELEGATE_AFFAIRS_TEAM', label: 'Delegate Affairs Team' },
];

export function UsersPage() {
  const { addToast } = useSync();
  const [users, setUsers] = useState([]);
  const [desks, setDesks] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    userId: '',
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    role: 'DELEGATE_AFFAIRS_TEAM',
    assignedDeskId: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, dRes] = await Promise.all([
        apiRequest('/api/users'),
        apiRequest('/api/desks'),
      ]);
      setUsers(uRes.users || []);
      setDesks(dRes.desks || []);
    } catch (err) {
      addToast(err.message || 'Failed to fetch users', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: {
          ...form,
          assignedDeskId: form.assignedDeskId || null,
        },
      });
      addToast(`User account ${form.userId} created.`, 'success');
      setForm({
        userId: '',
        fullName: '',
        email: '',
        mobile: '',
        password: '',
        role: 'DELEGATE_AFFAIRS_TEAM',
        assignedDeskId: '',
      });
      loadAll();
    } catch (err) {
      addToast(err.message || 'Failed to create user', 'error');
    }
  };

  const handleUpdateUser = async (id, patch, successMsg) => {
    try {
      await apiRequest(`/api/users/${id}`, { method: 'PATCH', body: patch });
      addToast(successMsg, 'success');
      loadAll();
    } catch (err) {
      addToast(err.message || 'Failed to update user', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#10213A]">Team & User Accounts</h2>
        <p className="text-xs text-slate-500">
          Super Admin management for Super Admin and Delegate Affairs Team accounts
        </p>
      </div>

      {/* Create Account Form */}
      <form
        onSubmit={handleCreateUser}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
          <UserPlus className="w-4 h-4 text-[#F59E0B]" />
          Provision New User Account
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">User ID *</label>
            <input
              type="text"
              required
              value={form.userId}
              onChange={(e) => setForm({ ...form, userId: e.target.value })}
              placeholder="e.g. delegate.team01"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Role *</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Initial Password (min 8 chars) *
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Assigned Desk</label>
            <select
              value={form.assignedDeskId}
              onChange={(e) => setForm({ ...form, assignedDeskId: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">No Specific Desk</option>
              {desks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mobile</label>
            <input
              type="text"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-xs font-semibold"
          >
            Create Account
          </button>
        </div>
      </form>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#10213A] text-white uppercase text-[11px]">
                <th className="px-3 py-2.5">User ID</th>
                <th className="px-3 py-2.5">Full Name</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Assigned Desk</th>
                <th className="px-3 py-2.5">Last Login / Active</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading user accounts...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isLocked =
                    u.locked_until && new Date(u.locked_until) > new Date();
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#10213A]">
                        {u.user_id}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-[11px] text-slate-500">{u.email || u.mobile || ''}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 font-medium">
                          <Shield className="w-3 h-3 text-[#10213A]" />
                          {u.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Delegate Affairs Team'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          value={u.assigned_desk_id || ''}
                          onChange={(e) =>
                            handleUpdateUser(
                              u.id,
                              { assignedDeskId: e.target.value || null },
                              `Updated desk for ${u.user_id}`
                            )
                          }
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                        >
                          <option value="">Unassigned</option>
                          {desks.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-500">
                        <div>
                          Login:{' '}
                          {u.last_login_at
                            ? new Date(u.last_login_at).toLocaleString()
                            : 'Never'}
                        </div>
                        <div>
                          Active:{' '}
                          {u.last_active_at
                            ? new Date(u.last_active_at).toLocaleString()
                            : '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={u.is_active ? 'Active' : 'Inactive'} />
                        {isLocked && (
                          <span className="ml-1 text-[10px] text-red-600 font-bold">LOCKED</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                        {isLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(
                                u.id,
                                { unlockAccount: true },
                                `Unlocked ${u.user_id}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500 text-white font-medium"
                          >
                            <LockOpen className="w-3 h-3" /> Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateUser(
                              u.id,
                              { isActive: !u.is_active },
                              `${u.is_active ? 'Deactivated' : 'Activated'} ${u.user_id}`
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-white font-medium ${
                            u.is_active ? 'bg-red-600' : 'bg-[#0D9488]'
                          }`}
                        >
                          {u.is_active ? (
                            <>
                              <UserX className="w-3 h-3" /> Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" /> Activate
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
