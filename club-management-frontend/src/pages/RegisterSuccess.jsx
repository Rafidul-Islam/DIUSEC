import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { createBkashPayment, getPaymentConfig } from "../lib/api";

function PayWithBkash({ registrationId }) {
  const [fee, setFee] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getPaymentConfig()
      .then((cfg) => {
        if (!cancelled) setFee(cfg);
      })
      .catch(() => {
        // payments unavailable — hide the section silently
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!fee) return null;

  const pay = async () => {
    setLoading(true);
    setError(null);
    try {
      const payment = await createBkashPayment(registrationId);
      // Hand off to bKash; it redirects back to /payment/result afterwards.
      window.location.assign(payment.bkashUrl);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-900 rounded-2xl p-8 text-center space-y-4 border border-pink-900/40">
      <h2 className="text-lg font-extrabold text-white tracking-tight">
        Pay the membership fee online
      </h2>
      <p className="text-sm text-gray-400">
        Skip the manual transfer — pay{" "}
        <span className="font-bold text-white">
          ৳{fee.feeBdt} {fee.currency}
        </span>{" "}
        securely with bKash. Your payment is verified automatically.
      </p>
      {error && (
        <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}
      <button
        onClick={pay}
        disabled={loading}
        className="h-12 px-8 rounded-2xl bg-gradient-to-r from-pink-600 to-rose-600 text-white text-sm font-bold hover:from-pink-500 hover:to-rose-500 disabled:opacity-60 transition shadow-lg shadow-pink-600/20"
      >
        {loading ? "Connecting to bKash..." : `Pay ৳${fee.feeBdt} with bKash`}
      </button>
      <p className="text-xs text-gray-500">
        Prefer manual payment? Send to the bKash/Nagad numbers on the form and keep your transaction ID.
      </p>
    </div>
  );
}

export default function RegisterSuccess() {
  const location = useLocation();
  const navigate = useNavigate();
  const registration = location.state?.registration;

  if (!registration) {
    return (
      <div className="min-h-screen bg-slate-950 py-16 px-4">
        <div className="max-w-xl mx-auto text-center space-y-4">
          <h1 className="text-2xl font-bold text-white">No submission found</h1>
          <p className="text-sm text-gray-400">
            Please submit the registration form first, or look up an existing
            application.
          </p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => navigate("/registration-form")}
              className="h-10 px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition"
            >
              Go to form
            </button>
            <Link
              to="/register/status"
              className="h-10 px-5 rounded-xl border border-gray-700 text-gray-200 text-sm font-semibold inline-flex items-center hover:border-blue-400 transition"
            >
              Check status
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 py-16 px-4">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="bg-slate-900 rounded-2xl p-8 text-center space-y-4 border border-green-900/40">
          <div className="w-14 h-14 mx-auto rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center">
            <span className="text-green-400 text-2xl">✓</span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            Application received
          </h1>
          <p className="text-sm text-gray-400">
            Thanks {registration.name || ""}! Your application is{" "}
            <span className="font-semibold text-yellow-400">
              {registration.status}
            </span>{" "}
            and pending review. A confirmation email is on its way.
          </p>
          <div className="p-4 bg-slate-950 rounded-xl border border-gray-800 text-left space-y-1">
            <p className="text-xs uppercase tracking-wider text-gray-500">
              Reference ID
            </p>
            <p className="text-sm font-mono text-sky-300 break-all">
              {registration.id}
            </p>
            <p className="text-xs text-gray-500 pt-1">
              Save this ID — you need it together with your email to check your
              application status.
            </p>
          </div>
          <div className="flex gap-3 justify-center pt-2">
            <Link
              to="/register/status"
              className="h-10 px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold inline-flex items-center hover:bg-blue-700 transition"
            >
              Check status
            </Link>
            <Link
              to="/"
              className="h-10 px-5 rounded-xl border border-gray-700 text-gray-200 text-sm font-semibold inline-flex items-center hover:border-blue-400 transition"
            >
              Back home
            </Link>
          </div>
        </div>
        <PayWithBkash registrationId={registration.id} />
      </div>
    </div>
  );
}
