import { Link, useLocation, useNavigate } from "react-router-dom";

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
      </div>
    </div>
  );
}
