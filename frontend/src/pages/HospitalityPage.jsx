import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, DoorOpen } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';

function isRoomGenderCompatible(room, gender) {
  return room.gender_restriction === 'Any' || room.gender_restriction === gender;
}

export function HospitalityPage({ mode = 'accommodation' }) {
  const { addToast, subscribe } = useSync();
  const [accomData, setAccomData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [roomForm, setRoomForm] = useState({
    roomNumber: '',
    buildingOrWing: '',
    genderRestriction: 'Any',
    capacity: 2,
    notes: '',
  });

  const [allocParticipantId, setAllocParticipantId] = useState('');
  const [allocRoomId, setAllocRoomId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/hospitality/accommodation');
      setAccomData(res);
    } catch (err) {
      addToast(err.message || 'Failed to load accommodation data', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
    const unsub = subscribe(() => loadData());
    return unsub;
  }, [loadData, subscribe]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/hospitality/rooms', {
        method: 'POST',
        body: roomForm,
      });
      addToast(`Room ${roomForm.roomNumber} added.`, 'success');
      setRoomForm({
        roomNumber: '',
        buildingOrWing: '',
        genderRestriction: 'Any',
        capacity: 2,
        notes: '',
      });
      loadData();
    } catch (err) {
      addToast(err.message || 'Failed to add room', 'error');
    }
  };

  const handleAllocate = async (participantId, roomId) => {
    if (!participantId || !roomId) return;
    try {
      await apiRequest('/api/hospitality/allocate', {
        method: 'POST',
        body: { participantId, roomId, checkInStatus: 'Allocated' },
      });
      addToast('Room allocated successfully.', 'success');
      setAllocParticipantId('');
      setAllocRoomId('');
      loadData();
    } catch (err) {
      addToast(err.message || 'Room allocation failed', 'error');
    }
  };

  const handleCheckStatus = async (participantId, checkInStatus) => {
    try {
      await apiRequest(`/api/hospitality/allocations/${participantId}/status`, {
        method: 'PATCH',
        body: { checkInStatus },
      });
      addToast(`Updated status to ${checkInStatus}`, 'success');
      loadData();
    } catch (err) {
      addToast(err.message || 'Status update failed', 'error');
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading accommodation module...</div>;
  }

  const summary = accomData?.summary || {};
  const rooms = accomData?.rooms || [];
  const participants = accomData?.participants || [];
  const selectedParticipant = participants.find((p) => p.id === allocParticipantId);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#10213A]">
          {mode === 'rooms' ? 'Room Allocation & Inventory' : 'Accommodation Management'}
        </h2>
        <p className="text-xs text-slate-500">
          Manage rooms, bed capacity, room assignments, check-in/check-out status, and vacancies
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ['Total Rooms', summary.totalRooms || 0],
          ['Vacant Rooms', summary.vacantRooms || 0],
          ['Bed Capacity', summary.totalCapacity || 0],
          ['Occupied Beds', summary.totalOccupied || 0],
          ['Requiring Room', summary.requiringAccommodation || 0],
          ['Checked In', summary.checkedIn || 0],
        ].map(([label, val]) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="text-[11px] font-medium text-slate-500">{label}</div>
            <div className="text-xl font-bold text-[#10213A] mt-1">{val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={handleCreateRoom}
          className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
            <Plus className="w-4 h-4 text-[#F59E0B]" />
            Add Accommodation Room
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Room No *</label>
              <input
                type="text"
                required
                value={roomForm.roomNumber}
                onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })}
                placeholder="e.g. A-101"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Capacity *</label>
              <input
                type="number"
                min={1}
                required
                value={roomForm.capacity}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Building / Wing</label>
              <input
                type="text"
                value={roomForm.buildingOrWing}
                onChange={(e) => setRoomForm({ ...roomForm, buildingOrWing: e.target.value })}
                placeholder="North Hostel"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Gender</label>
              <select
                value={roomForm.genderRestriction}
                onChange={(e) => setRoomForm({ ...roomForm, genderRestriction: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="Any">Any</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold hover:bg-[#172F4D]"
          >
            Create Room
          </button>
        </form>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#10213A]">
            <Building2 className="w-4 h-4 text-[#0D9488]" />
            Assign or Change Participant Room
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <select
              value={allocParticipantId}
              onChange={(e) => {
                setAllocParticipantId(e.target.value);
                setAllocRoomId('');
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select Participant...</option>
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.registration_id} — {p.full_name} ({p.room_number || 'Unassigned'})
                </option>
              ))}
            </select>
            <select
              value={allocRoomId}
              onChange={(e) => setAllocRoomId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select Room...</option>
              {rooms
                .filter(
                  (r) =>
                    (r.vacant_beds > 0 || r.id === selectedParticipant?.room_id) &&
                    r.is_active &&
                    selectedParticipant &&
                    isRoomGenderCompatible(r, selectedParticipant.gender)
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.room_number} ({r.building_or_wing || 'Main'}) — {r.vacant_beds} vacant
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => handleAllocate(allocParticipantId, allocRoomId)}
              disabled={!allocParticipantId || !allocRoomId}
              className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-semibold disabled:opacity-50"
            >
              Assign Room
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {rooms.map((r) => (
          <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DoorOpen className="w-4 h-4 text-[#10213A]" />
                <span className="font-bold text-sm text-[#10213A]">Room {r.room_number}</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  r.vacant_beds > 0
                    ? 'bg-teal-50 text-teal-700 border border-teal-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {r.occupied_count}/{r.capacity} Occupied
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              {r.building_or_wing || 'Main Wing'} • Gender: {r.gender_restriction}
            </div>
            {(r.occupants || []).length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">Vacant room</p>
            ) : (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                {r.occupants.map((o) => (
                  <div
                    key={o.participantId}
                    className="flex items-center justify-between gap-2 text-xs bg-slate-50 p-2 rounded"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{o.fullName}</div>
                      <div className="text-[10px] text-slate-500">{o.registrationId}</div>
                    </div>
                    <StatusBadge status={o.checkInStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-bold text-[#10213A]">
          Participants Requiring Accommodation
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#10213A] text-white uppercase text-[11px]">
                <th className="px-3 py-2.5">BRYS ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Gender / State</th>
                <th className="px-3 py-2.5">Room</th>
                <th className="px-3 py-2.5">Check-In Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {participants.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5 font-mono font-semibold text-[#10213A]">
                    {p.registration_id}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">{p.full_name}</td>
                  <td className="px-3 py-2.5">
                    {p.gender} • {p.state}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">
                    {p.room_number ? `Room ${p.room_number}` : 'Unassigned'}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={p.check_in_status || 'Pending'} />
                  </td>
                  <td className="px-3 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                    {p.allocation_id && p.check_in_status !== 'Checked In' && (
                      <button
                        type="button"
                        onClick={() => handleCheckStatus(p.id, 'Checked In')}
                        className="px-2.5 py-1 rounded bg-[#0D9488] text-white font-semibold"
                      >
                        Check In
                      </button>
                    )}
                    {p.allocation_id && p.check_in_status === 'Checked In' && (
                      <button
                        type="button"
                        onClick={() => handleCheckStatus(p.id, 'Checked Out')}
                        className="px-2.5 py-1 rounded bg-slate-700 text-white font-semibold"
                      >
                        Check Out
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
