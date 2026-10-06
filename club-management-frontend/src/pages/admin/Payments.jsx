import { useCallback, useEffect, useState } from "react";
import { adminListPayments, adminVerifyTrx } from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, StatusBadge } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { btnPrimary, inputCls } from "../../components/admin/classes";

const statuses = ["", "INITIATED", "COMPLETED", "FAILED", "CANCELLED", "EXPIRED"];

export default function Payments() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [trxInput, setTrxInput] = useState("");
  const [verification, setVerification] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(() => {
    adminListPayments(getAdminToken(), { status: status || undefined, page, limit: 10 })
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

  const verify = async (e) => {
    e.preventDefault();
    setVerifying(true);
    setVerification(null);
    setError(null);
    try {
      const result = await adminVerifyTrx(getAdminToken(), trxInput.trim());
      setVerification(result);
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-bold text-white mb-1">Verify a wallet transaction ID</h3>
        <p className="text-xs text-gray-500 mb-3">
          Looks up a manually entered bKash TrxID (e.g. from the registration form) directly with bKash.
        </p>
        <form className="flex gap-2" onSubmit={verify}>
          <input
            className={inputCls}
            placeholder="e.g. 9HX7K2LMNQ"
            value={trxInput}
            onChange={(e) => setTrxInput(e.target.value)}
          />
          <button type="submit" className={btnPrimary} disabled={verifying}>
            {verifying ? "Checking..." : "Verify"}
          </button>
        </form>
        {verification && (
          <pre className="text-xs text-gray-300 whitespace-pre-wrap bg-slate-950 rounded-xl p-4 mt-3 overflow-x-auto">
            {JSON.stringify(verification, null, 2)}
          </pre>
        )}
      </Card>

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
          <p className="text-sm text-gray-500">No payments found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">Invoice</th>
                  <th className="py-2 pr-4">Applicant</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">TrxID</th>
                  <th className="py-2 pr-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 font-mono text-xs text-sky-300">
                      {p.merchant_invoice_no}
                    </td>
                    <td className="py-2.5 pr-4 text-gray-300">{p.registration_email || "—"}</td>
                    <td className="py-2.5 pr-4 text-white font-medium">
                      ৳{p.amount} {p.currency}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-gray-300">
                      {p.trx_id || "—"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge value={p.status} />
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
