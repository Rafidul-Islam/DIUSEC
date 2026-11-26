import { useEffect, useState } from "react";
import { createBkashPayment, getPaymentConfig, getRegistrationStatus } from "../lib/api";

function PayNowButton({ referenceId }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getPaymentConfig()
      .then((cfg) => {
        if (!cancelled) setConfig(cfg);
      })
      .catch(() => {
        if (!cancelled) setConfig({ bkash: { enabled: false } });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!config) {
    return <span className="text-xs text-gray-500">Checking payment availability…</span>;
  }
  if (!config.bkash?.enabled) {
    return <span className="text-xs text-yellow-400">Online payment unavailable</span>;
  }

  const pay = async () => {
    setLoading(true);
    setError(null);
    try {
      const payment = await createBkashPayment(referenceId);
      const url = payment.bkashUrl || payment.gatewayUrl;
      if (!url) throw new Error("No bKash checkout URL returned");
      window.location.assign(url);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        onClick={pay}
        disabled={loading}
        className="h-8 px-4 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 text-white text-xs font-bold hover:from-pink-500 hover:to-rose-500 disabled:opacity-60 transition"
      >
        {loading
          ? "Connecting..."
          : config.bkash.mock
            ? "Pay now with bKash (test mode)"
            : "Pay now with bKash"}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </span>
  );
}

const statusColor = {
  PENDING: "text-yellow-400",
  APPROVED: "text-green-400",
  REJECTED: "text-red-400",
};

export default function RegistrationStatus() {
  const [referenceId, setReferenceId] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await getRegistrationStatus(referenceId.trim(), email.trim());
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 py-14 px-4">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <p className="text-sm uppercase tracking-[0.3em] text-sky-500">
            Application Tracker
          </p>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            Check your status
          </h1>
          <p className="text-sm text-gray-400">
            Enter the reference ID from your confirmation screen and the email
            you applied with.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-slate-900 rounded-2xl p-6 space-y-4 border border-gray-800"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-400">
              Reference ID <span className="text-red-500">*</span>
            </label>
            <input
              className="w-full h-10 px-3 rounded-lg border border-gray-700 bg-slate-800 text-sm text-white font-mono outline-none focus:border-blue-400"
              placeholder="e.g. 33dd1aa6-…"
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-400">
              Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              className="w-full h-10 px-3 rounded-lg border border-gray-700 bg-slate-800 text-sm text-white outline-none focus:border-blue-400"
              placeholder="you@diu.edu.bd"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error && (
            <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition"
          >
            {loading ? "Checking..." : "Check status"}
          </button>
        </form>

        {result && (
          <div className="bg-slate-900 rounded-2xl p-6 border border-gray-800 space-y-2">
            <p className="text-xs uppercase tracking-wider text-gray-500">
              Application status
            </p>
            <p className={`text-2xl font-extrabold ${statusColor[result.status] || "text-white"}`}>
              {result.status}
            </p>
            {result.createdAt && (
              <p className="text-xs text-gray-500">
                Submitted: {new Date(result.createdAt).toLocaleString()}
              </p>
            )}
            {result.reviewedAt && (
              <p className="text-xs text-gray-500">
                Reviewed: {new Date(result.reviewedAt).toLocaleString()}
              </p>
            )}
            {result.status === "APPROVED" && (
              <p className="text-sm text-gray-300 pt-1">
                Approved! Contact the club admin to receive your membership ID.
              </p>
            )}
            <div className="flex items-center gap-2 pt-1">
              <p className="text-xs text-gray-500">Fee payment:</p>
              {result.paymentStatus === "PAID" ? (
                <span className="text-xs font-bold text-green-400">PAID ✓</span>
              ) : (
                <PayNowButton referenceId={referenceId} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
