import { useCallback, useEffect, useState } from "react";
import { adminListEmails, adminRetryEmail } from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, StatusBadge, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { btnGhost, inputCls } from "../../components/admin/classes";

const statuses = ["", "QUEUED", "SENT", "FAILED"];

export default function Emails() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState("FAILED");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(null);

  const load = useCallback(() => {
    adminListEmails(getAdminToken(), { status: status || undefined, page, limit: 10 })
      .then(({ rows, meta }) => {
        setRows(rows);
        setMeta(meta);
      })
      .catch((err) => {
        if (!guard(err)) setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [status, page, guard]);

  useEffect(load, [load]);

  const retry = async (id) => {
    setRetrying(id);
    setError(null);
    try {
      await adminRetryEmail(getAdminToken(), id);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setRetrying(null);
    }
  };

  return (
    <div className="space-y-4">
      <select
        className={inputCls}
        value={status}
        onChange={(e) => {
          setStatus(e.target.value);
          setPage(1);
        }}
      >
        {statuses.map((s) => (
          <option key={s} value={s}>
            {s || "All statuses"}
          </option>
        ))}
      </select>

      {error && (
        <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}

      <Card>
        {loading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">No emails found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">To</th>
                  <th className="py-2 pr-4">Template</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Attempts</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 text-gray-300">{m.to_email}</td>
                    <td className="py-2.5 pr-4 text-gray-300 font-mono text-xs">{m.template}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge value={m.status} />
                    </td>
                    <td className="py-2.5 pr-4 text-gray-400">{m.attempts}</td>
                    <td className="py-2.5">
                      {m.status === "FAILED" && (
                        <button
                          className={btnGhost}
                          disabled={retrying === m.id}
                          onClick={() => retry(m.id)}
                        >
                          {retrying === m.id ? "Retrying..." : "Retry"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager meta={meta} page={page} setPage={setPage} />
      </Card>
    </div>
  );
}
