import { useCallback, useEffect, useState } from "react";
import { adminListAudit } from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { inputCls } from "../../components/admin/classes";

export default function Audit() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [entityInput, setEntityInput] = useState("");
  const [entity, setEntity] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    adminListAudit(getAdminToken(), { entity: entity || undefined, page, limit: 20 })
      .then(({ rows, meta }) => {
        setRows(rows);
        setMeta(meta);
      })
      .catch((err) => {
        if (!guard(err)) setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [entity, page, guard]);

  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setEntity(entityInput);
          setPage(1);
        }}
      >
        <input
          className={inputCls}
          placeholder="Filter by entity (e.g. registration, member, event)..."
          value={entityInput}
          onChange={(e) => setEntityInput(e.target.value)}
        />
        <button
          type="submit"
          className="h-10 px-4 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700"
        >
          Filter
        </button>
      </form>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <Card>
        {loading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">No audit entries found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">When</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2 pr-4">Change</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 text-gray-500 text-xs">
                      {a.created_at ? new Date(a.created_at).toLocaleString() : "—"}
                    </td>
                    <td className="py-2.5 pr-4 text-gray-300 text-xs">
                      {a.actor_type}
                    </td>
                    <td className="py-2.5 pr-4 text-white font-mono text-xs">{a.action}</td>
                    <td className="py-2.5 pr-4 text-gray-300 text-xs font-mono">
                      {a.entity}
                    </td>
                    <td className="py-2.5 text-gray-400 text-xs">
                      {a.old_status || a.new_status
                        ? `${a.old_status || "—"} → ${a.new_status || "—"}`
                        : "—"}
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
