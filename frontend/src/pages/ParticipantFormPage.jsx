import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, ShieldCheck, Upload } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';

function computeAge(dob) {
  if (!dob) return '';
  const b = new Date(dob);
  if (Number.isNaN(b.getTime())) return '';
  const ref = new Date('2026-12-27');
  let age = ref.getFullYear() - b.getFullYear();
  const m = ref.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < b.getDate())) age -= 1;
  return age >= 0 ? String(age) : '';
}

export function ParticipantFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { addToast } = useSync();

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'Male',
    mobile: '',
    email: '',
    state: '',
    district: '',
    aadhaarNumber: '',
    aadhaarCollectedConsent: false,
    accommodationRequired: false,
    reportingDate: '2026-12-27',
    reportingTime: '09:00',
    registrationCategory: 'Delegate',
    specialRequirements: '',
    adminRemarks: '',
    arrivalInfo: '',
  });

  const [files, setFiles] = useState({
    passportPhoto: null,
    aadhaarDoc: null,
    supportingDoc: null,
  });

  useEffect(() => {
    if (!isEdit) return;
    apiRequest(`/api/participants/${id}`)
      .then((res) => {
        const p = res.participant;
        setForm({
          fullName: p.full_name || '',
          dateOfBirth: p.date_of_birth ? String(p.date_of_birth).slice(0, 10) : '',
          gender: p.gender || 'Male',
          mobile: p.mobile || '',
          email: p.email || '',
          state: p.state || '',
          district: p.district || '',
          aadhaarNumber: '',
          aadhaarCollectedConsent: Boolean(p.aadhaar_collected_consent),
          accommodationRequired: Boolean(p.accommodation_required),
          reportingDate: p.reporting_date ? String(p.reporting_date).slice(0, 10) : '',
          reportingTime: p.reporting_time || '',
          registrationCategory: p.registration_category || 'Delegate',
          specialRequirements: p.special_requirements || '',
          adminRemarks: p.admin_remarks || '',
          arrivalInfo: p.arrival_info || '',
        });
      })
      .catch((err) => setError(err.message || 'Failed to load participant'))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const agePreview = useMemo(() => computeAge(form.dateOfBirth), [form.dateOfBirth]);

  const update = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        fd.append(k, String(v ?? ''));
      });
      if (files.passportPhoto) fd.append('passportPhoto', files.passportPhoto);
      if (files.aadhaarDoc) fd.append('aadhaarDoc', files.aadhaarDoc);
      if (files.supportingDoc) fd.append('supportingDoc', files.supportingDoc);

      if (isEdit) {
        await apiRequest(`/api/participants/${id}`, {
          method: 'PATCH',
          body: fd,
          isFormData: true,
        });
        addToast('Participant details updated successfully.', 'success');
        navigate(`/participants/${id}`);
      } else {
        const res = await apiRequest('/api/participants', {
          method: 'POST',
          body: fd,
          isFormData: true,
        });
        addToast(
          `Participant registered successfully! ID: ${res.participant.registration_id}`,
          'success'
        );
        navigate(`/participants/${res.participant.id}`);
      }
    } catch (err) {
      setError(err.message || 'Failed to save participant');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading form...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/participants"
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-xl font-bold text-[#10213A]">
              {isEdit ? 'Edit Participant Record' : 'Add New Participant'}
            </h2>
            <p className="text-xs text-slate-500">
              {isEdit
                ? 'Update personal, event, or uploaded file records'
                : 'Unique BRYS2026-XXXX Registration ID will be generated automatically'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Personal Information */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#10213A] border-b border-slate-100 pb-2">
            1. Personal Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => update('fullName', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gender *
              </label>
              <select
                value={form.gender}
                onChange={(e) => update('gender', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => update('dateOfBirth', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Age (Auto-calculated)
              </label>
              <input
                type="text"
                readOnly
                value={agePreview ? `${agePreview} years` : '—'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mobile Number *
              </label>
              <input
                type="tel"
                required
                value={form.mobile}
                onChange={(e) => update('mobile', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                State *
              </label>
              <input
                type="text"
                required
                value={form.state}
                onChange={(e) => update('state', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                District *
              </label>
              <input
                type="text"
                required
                value={form.district}
                onChange={(e) => update('district', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </section>

        {/* File Uploading & Aadhaar */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <ShieldCheck className="w-4 h-4 text-[#0D9488]" />
            <h3 className="text-sm font-bold text-[#10213A]">
              2. File Uploads & Aadhaar Information (Private Encrypted Storage)
            </h3>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <strong>Data Protection & UIDAI Policy:</strong> Collect Aadhaar numbers/documents only
            where legally permitted and genuinely necessary. Stored numbers are encrypted at rest
            and displayed in masked form (<code>XXXX-XXXX-1234</code>) by default.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Aadhaar Number (12 digits, optional)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={12}
                placeholder={isEdit ? 'Leave blank to retain existing' : '12-digit Aadhaar'}
                value={form.aadhaarNumber}
                onChange={(e) =>
                  update('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.aadhaarCollectedConsent}
                  onChange={(e) => update('aadhaarCollectedConsent', e.target.checked)}
                  className="rounded border-slate-300"
                />
                Participant consent recorded & collection strictly necessary
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <label className="block text-xs font-semibold text-[#10213A]">
                <Upload className="w-3.5 h-3.5 inline mr-1" />
                Passport-size Photograph
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) =>
                  setFiles((f) => ({ ...f, passportPhoto: e.target.files?.[0] || null }))
                }
                className="block w-full text-xs text-slate-600"
              />
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <label className="block text-xs font-semibold text-[#10213A]">
                <Upload className="w-3.5 h-3.5 inline mr-1" />
                Aadhaar Document (Private)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) =>
                  setFiles((f) => ({ ...f, aadhaarDoc: e.target.files?.[0] || null }))
                }
                className="block w-full text-xs text-slate-600"
              />
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
              <label className="block text-xs font-semibold text-[#10213A]">
                <Upload className="w-3.5 h-3.5 inline mr-1" />
                Supporting File / ID Document
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) =>
                  setFiles((f) => ({ ...f, supportingDoc: e.target.files?.[0] || null }))
                }
                className="block w-full text-xs text-slate-600"
              />
            </div>
          </div>
        </section>

        {/* Event & Accommodation Information */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#10213A] border-b border-slate-100 pb-2">
            3. Event & Accommodation Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Registration Category
              </label>
              <select
                value={form.registrationCategory}
                onChange={(e) => update('registrationCategory', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Delegate">Delegate</option>
                <option value="Speaker">Speaker</option>
                <option value="Youth Representative">Youth Representative</option>
                <option value="Observer">Observer</option>
                <option value="VIP Guest">VIP Guest</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Accommodation Required
              </label>
              <select
                value={form.accommodationRequired ? 'yes' : 'no'}
                onChange={(e) => update('accommodationRequired', e.target.value === 'yes')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reporting Date
              </label>
              <input
                type="date"
                value={form.reportingDate}
                onChange={(e) => update('reportingDate', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reporting Time
              </label>
              <input
                type="time"
                value={form.reportingTime}
                onChange={(e) => update('reportingTime', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Special Requirements / Arrival Info
              </label>
              <textarea
                rows={2}
                value={form.specialRequirements}
                onChange={(e) => update('specialRequirements', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Remarks
              </label>
              <textarea
                rows={2}
                value={form.adminRemarks}
                onChange={(e) => update('adminRemarks', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <Link
            to="/participants"
            className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#10213A] hover:bg-[#172F4D] text-white text-sm font-semibold disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {submitting
              ? 'Saving to Database...'
              : isEdit
                ? 'Save Changes'
                : 'Register Participant'}
          </button>
        </div>
      </form>
    </div>
  );
}
