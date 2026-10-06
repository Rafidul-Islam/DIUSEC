import { useCallback, useEffect, useState } from "react";
import {
  adminApproveRegistration,
  adminListRegistrationsPaged,
  adminRejectRegistration,
} from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, StatusBadge, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { btnGhost, btnPrimary, inputCls } from "../../components/admin/classes";

const statuses = ["", "PENDING", "APPROVED", "REJECTED"];

export default function Registrations() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState("PENDING");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(null);
  const [detail, setDetail] = useState(null);

  const load = useCallback(() => {
    adminListRegistrationsPaged(getAdminToken(), {
      status: status || undefined,
      search: search || undefined,
      page,
      limit: 10,
    })
      .then(({ rows, meta }) => {
        setRows(rows);
        setMeta(meta);
      })
      .catch((err) => {
        if (!guard(err)) setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [status, search, page, guard]);

  useEffect(load, [load]);

  const act = async (id, fn) => {
    setActing(id);
    setError(null);
    try {
      await fn(getAdminToken(), id, note || null);
      setDetail(null);
      setNote("");
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setActing(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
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
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput);
            setPage(1);
          }}
        >
          <input
            className={inputCls}
            placeholder="Search email / name / ID..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button type="submit" className={btnPrimary}>
            Search
          </button>
        </form>
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}

      <Card>
        {loading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">No registrations found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">Applicant</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Submitted</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 text-white font-medium">
                      {r.snapshot?.name || "—"}
                    </td>
                    <td className="py-2.5 pr-4 text-gray-300">{r.email}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge value={r.status} />
                    </td>
                    <td className="py-2.5 pr-4 text-gray-500 text-xs">
                      {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                    </td>
                    <td className="py-2.5 flex gap-2 flex-wrap">
                      <button className={btnGhost} onClick={() => setDetail(r)}>
                        View
                      </button>
                      {r.status === "PENDING" && (
                        <>
                          <button
                            disabled={acting === r.id}
                            className="h-9 px-3 rounded-xl bg-green-600 text-white text-sm hover:bg-green-700 disabled:opacity-50"
                            onClick={() => act(r.id, adminApproveRegistration)}
                          >
                            Approve
                          </button>
                          <button
                            disabled={acting === r.id}
                            className="h-9 px-3 rounded-xl bg-red-600/80 text-white text-sm hover:bg-red-700 disabled:opacity-50"
                            onClick={() => act(r.id, adminRejectRegistration)}
                          >
                            Reject
                          </button>
                        </>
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

      {detail && (
        <Card>
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-bold text-white">Application detail</h3>
            <button className={btnGhost} onClick={() => setDetail(null)}>
              Close
            </button>
          </div>
          <pre className="text-xs text-gray-300 whitespace-pre-wrap bg-slate-950 rounded-xl p-4 overflow-x-auto">
            {JSON.stringify(
              {
                id: detail.id,
                status: detail.status,
                email: detail.email,
                institutional_id: detail.institutional_id,
                snapshot: detail.snapshot,
                reviewed_by: detail.reviewed_by_email || detail.reviewed_by,
                review_note: detail.review_note,
                created_at: detail.created_at,
              },
              null,
              2
            )}
          </pre>
          {detail.status === "PENDING" && (
            <div className="flex gap-2 mt-3 flex-wrap items-center">
              <input
                className={`${inputCls} flex-1 min-w-[200px]`}
                placeholder="Reviewer note (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button
                className="h-10 px-4 rounded-xl bg-green-600 text-white text-sm hover:bg-green-700"
                onClick={() => act(detail.id, adminApproveRegistration)}
              >
                Approve
              </button>
              <button
                className="h-10 px-4 rounded-xl bg-red-600/80 text-white text-sm hover:bg-red-700"
                onClick={() => act(detail.id, adminRejectRegistration)}
              >
                Reject
              </button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
