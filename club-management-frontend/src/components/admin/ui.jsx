export function Card({ children, className = "" }) {
  return (
    <div className={`bg-slate-900 rounded-2xl border border-gray-800 p-5 ${className}`}>
      {children}
    </div>
  );
}

const badgeColors = {
  PENDING: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
  ACTIVE: "bg-green-500/15 text-green-400 border-green-500/30",
  APPROVED: "bg-green-500/15 text-green-400 border-green-500/30",
  PUBLISHED: "bg-green-500/15 text-green-400 border-green-500/30",
  SENT: "bg-green-500/15 text-green-400 border-green-500/30",
  REJECTED: "bg-red-500/15 text-red-400 border-red-500/30",
  CANCELLED: "bg-red-500/15 text-red-400 border-red-500/30",
  FAILED: "bg-red-500/15 text-red-400 border-red-500/30",
  DRAFT: "bg-gray-500/15 text-gray-300 border-gray-500/30",
  QUEUED: "bg-gray-500/15 text-gray-300 border-gray-500/30",
  ARCHIVED: "bg-gray-500/15 text-gray-400 border-gray-500/30",
  SUSPENDED: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  INACTIVE: "bg-gray-500/15 text-gray-400 border-gray-500/30",
};

export function StatusBadge({ value }) {
  const cls = badgeColors[value] || "bg-gray-500/15 text-gray-300 border-gray-500/30";
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {value}
    </span>
  );
}

export function Pager({ meta, page, setPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center gap-3 mt-4">
      <button
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
        className="h-9 px-4 rounded-xl border border-gray-700 text-sm disabled:opacity-40"
      >
        ← Prev
      </button>
      <span className="text-xs text-gray-500">
        Page {meta.page} of {meta.totalPages} ({meta.total} total)
      </span>
      <button
        disabled={page >= meta.totalPages}
        onClick={() => setPage(page + 1)}
        className="h-9 px-4 rounded-xl border border-gray-700 text-sm disabled:opacity-40"
      >
        Next →
      </button>
    </div>
  );
}
