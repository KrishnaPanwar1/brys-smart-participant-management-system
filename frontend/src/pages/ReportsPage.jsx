import { useCallback, useEffect, useState } from 'react';
import { FileBarChart2, Download } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSync } from '../context/SyncContext.jsx';

export function ReportsPage() {
  const { addToast } = useSync();
  const [catalog, setCatalog] = useState([]);
  const [selectedReport, setSelectedReport] = useState('complete-participants');
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/reports')
      .then((res) => setCatalog(res.reports || []))
      .catch(() => {});
  }, []);

  const loadReport = useCallback(
    async (reportId) => {
      setLoading(true);
      try {
        const res = await apiRequest(`/api/reports/${reportId}?format=json`);
        setReportData(res);
      } catch (err) {
        addToast(err.message || 'Unable to load this report', 'error');
        setReportData(null);
      } finally {
        setLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    loadReport(selectedReport);
  }, [selectedReport, loadReport]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#10213A]">Reports & Exports</h2>
          <p className="text-xs text-slate-500">
            Role-restricted operational reports • Aadhaar numbers and document images are never
            included in standard exports
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/reports/${selectedReport}?format=xlsx`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0D9488] text-white text-xs font-semibold hover:bg-teal-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel (.xlsx)
          </a>
          <a
            href={`/api/reports/${selectedReport}?format=csv`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <a
            href={`/api/reports/${selectedReport}?format=pdf`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#10213A] text-white text-xs font-semibold hover:bg-[#172F4D]"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Report Selector List */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1">
          <div className="px-2 py-1.5 text-[11px] font-bold uppercase text-slate-500">
            13 Official Reports
          </div>
          {catalog.map((r, idx) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedReport(r.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                selectedReport === r.id
                  ? 'bg-[#10213A] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="text-[10px] opacity-70 w-4">{idx + 1}.</span>
              <span className="truncate">{r.title}</span>
            </button>
          ))}
        </div>

        {/* Report Data Preview */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileBarChart2 className="w-4 h-4 text-[#F59E0B]" />
              <h3 className="text-sm font-bold text-[#10213A]">
                {reportData?.title || 'Report Preview'}
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              {reportData?.rows?.length || 0} row(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 uppercase text-[11px]">
                  {(reportData?.columns || []).map((c) => (
                    <th key={c.key} className="px-3 py-2.5 whitespace-nowrap">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={reportData?.columns?.length || 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      Generating report preview...
                    </td>
                  </tr>
                ) : (reportData?.rows || []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={reportData?.columns?.length || 5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      No records match this report.
                    </td>
                  </tr>
                ) : (
                  reportData.rows.map((row, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      {reportData.columns.map((c) => (
                        <td key={c.key} className="px-3 py-2 whitespace-nowrap">
                          {row[c.key] === null || row[c.key] === undefined || row[c.key] === ''
                            ? '—'
                            : String(row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
