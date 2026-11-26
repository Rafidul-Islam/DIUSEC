import { Link, useSearchParams } from "react-router-dom";

const copy = {
  completed: {
    title: "Payment successful",
    body: "Your membership fee is paid and verified. Keep your transaction ID below for your records.",
    tone: "text-green-400",
  },
  failed: {
    title: "Payment failed",
    body: "The gateway could not complete this payment — no money was taken by the club. You can try again from your confirmation screen.",
    tone: "text-red-400",
  },
  cancelled: {
    title: "Payment cancelled",
    body: "You cancelled the payment authorization. Nothing was charged — try again whenever you're ready.",
    tone: "text-yellow-400",
  },
  expired: {
    title: "Payment expired",
    body: "The payment session timed out before authorization. Please start a fresh payment.",
    tone: "text-yellow-400",
  },
  error: {
    title: "Something went wrong",
    body: "We couldn't confirm this payment. Use the status tracker or contact the club before paying again.",
    tone: "text-red-400",
  },
};

export default function PaymentResult() {
  const [params] = useSearchParams();
  const status = (params.get("status") || "error").toLowerCase();
  const provider = params.get("provider");
  const invoice = params.get("invoice");
  const trxId = params.get("trxId");
  const approved = params.get("approved") === "1";
  const memberId = params.get("memberId");
  const view = copy[status] || copy.error;
  const providerLabel =
    provider === "sslcommerz" ? "SSLCommerz" : provider === "bkash" ? "bKash" : null;

  return (
    <div className="min-h-screen bg-slate-950 py-16 px-4">
      <div className="max-w-xl mx-auto bg-slate-900 rounded-2xl border border-gray-800 p-8 text-center space-y-4">
        <h1 className={`text-2xl font-extrabold ${view.tone}`}>{view.title}</h1>
        <p className="text-sm text-gray-400">{view.body}</p>
        {status === "completed" && approved && memberId && (
          <div className="p-4 bg-green-500/10 rounded-xl border border-green-500/40 space-y-1">
            <p className="text-xs uppercase tracking-wider text-green-400">
              You're an active member
            </p>
            <p className="text-lg font-mono font-bold text-green-300 break-all">
              {memberId}
            </p>
            <p className="text-xs text-gray-400">
              Your verified payment approved you instantly — this ID was also emailed to you.
            </p>
          </div>
        )}
        {status === "completed" && !approved && (
          <p className="text-sm text-yellow-300 bg-yellow-500/10 border border-yellow-500/30 rounded-xl px-4 py-2.5">
            Payment received and verified — an admin will finalize your approval shortly.
          </p>
        )}
        {(invoice || trxId) && (
          <div className="p-4 bg-slate-950 rounded-xl border border-gray-800 text-left space-y-1">
            {providerLabel && (
              <p className="text-xs uppercase tracking-wider text-gray-500">via {providerLabel}</p>
            )}
            {invoice && (
              <p className="text-sm font-mono text-sky-300 break-all">Invoice: {invoice}</p>
            )}
            {trxId && (
              <p className="text-sm font-mono text-green-300 break-all">TrxID: {trxId}</p>
            )}
          </div>
        )}
        <div className="flex gap-3 justify-center pt-2">
          <Link
            to="/register/status"
            className="h-10 px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold inline-flex items-center hover:bg-blue-700 transition"
          >
            Track application
          </Link>
          <Link
            to="/"
            className="h-10 px-5 rounded-xl border border-gray-700 text-gray-200 text-sm font-semibold inline-flex items-center hover:border-blue-400 transition"
          >
            Back home
          </Link>
        </div>
      </div>
    </div>
  );
}
