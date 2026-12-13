import { useState } from 'react';
import { Download, Maximize2, RotateCw, X, ZoomIn, ZoomOut, ShieldAlert } from 'lucide-react';

export function DocumentViewer({ doc, title }) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  if (!doc) {
    return (
      <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center bg-slate-50">
        <p className="text-sm text-slate-500">No {title} uploaded</p>
      </div>
    );
  }

  const isPdf = doc.mimeType === 'application/pdf';

  const renderPreview = (isModal = false) => {
    if (isPdf) {
      return (
        <iframe
          src={doc.url}
          title={title}
          className={`w-full bg-white rounded border border-slate-200 ${
            isModal ? 'h-[78vh]' : 'h-72'
          }`}
        />
      );
    }

    return (
      <div
        className={`overflow-auto bg-slate-100 rounded border border-slate-200 flex items-center justify-center ${
          isModal ? 'h-[78vh]' : 'h-72'
        }`}
      >
        <img
          src={doc.url}
          alt={title}
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
            transition: 'transform 150ms ease',
          }}
          className="max-h-full max-w-full object-contain select-none"
        />
      </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[#10213A]">{title}</h4>
          <p className="text-xs text-slate-500">
            {doc.originalFilename || 'Document'} • {(doc.fileSize / 1024).toFixed(1)} KB
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {!isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
                title="Rotate 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
            title="Full-size Preview"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          {doc.canDownload ? (
            <a
              href={`${doc.url}&download=1`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#10213A] text-white text-xs font-medium hover:bg-[#172F4D]"
              title="Download Document"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-500 text-xs"
              title="Download restricted by role policy"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              View Only
            </span>
          )}
        </div>
      </div>

      {renderPreview(false)}

      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-5xl p-4 flex flex-col gap-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="font-semibold text-[#10213A]">{title} — Full Preview</div>
              <div className="flex items-center gap-2">
                {!isPdf && (
                  <>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                      className="px-2 py-1 text-xs border rounded"
                    >
                      - Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                      className="px-2 py-1 text-xs border rounded"
                    >
                      + Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="px-2 py-1 text-xs border rounded"
                    >
                      Rotate
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {renderPreview(true)}
          </div>
        </div>
      )}
    </div>
  );
}
