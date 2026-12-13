const STYLES = {
  Approved: 'bg-teal-50 text-teal-700 border-teal-200',
  Verified: 'bg-teal-50 text-teal-700 border-teal-200',
  Present: 'bg-teal-50 text-teal-700 border-teal-200',
  'Checked In': 'bg-teal-50 text-teal-700 border-teal-200',
  'Valid Offline Signature': 'bg-teal-50 text-teal-700 border-teal-200',
  Active: 'bg-teal-50 text-teal-700 border-teal-200',

  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'Requires Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Late: 'bg-amber-50 text-amber-800 border-amber-200',
  Allocated: 'bg-blue-50 text-blue-700 border-blue-200',
  Excused: 'bg-slate-100 text-slate-700 border-slate-300',
  'Checked Out': 'bg-slate-100 text-slate-700 border-slate-300',

  Rejected: 'bg-red-50 text-red-700 border-red-200',
  Mismatch: 'bg-red-50 text-red-700 border-red-200',
  'Invalid Signature': 'bg-red-50 text-red-700 border-red-200',
  Absent: 'bg-slate-100 text-slate-600 border-slate-200',
  Inactive: 'bg-red-50 text-red-700 border-red-200',
};

export function StatusBadge({ status, className = '' }) {
  const style = STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style} ${className}`}
    >
      {status || 'Unknown'}
    </span>
  );
}
