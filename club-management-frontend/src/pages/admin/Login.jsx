import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { adminLogin } from "../../lib/api";
import { getAdminSession, setAdminToken } from "../../lib/adminAuth";

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  if (getAdminSession()) {
    return <Navigate to="/admin" replace />;
  }

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await adminLogin(email.trim(), password);
      setAdminToken(data.accessToken);
      navigate("/admin");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-slate-900 rounded-2xl border border-gray-800 p-8 space-y-4"
      >
        <div className="text-center space-y-1">
          <p className="text-xs uppercase tracking-[0.3em] text-sky-500">
            DIU SEC · Admin
          </p>
          <h1 className="text-xl font-extrabold text-white">Sign in</h1>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm text-gray-400">Admin email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-gray-700 bg-slate-800 text-sm text-white outline-none focus:border-sky-500"
            placeholder="admin@example.com"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm text-gray-400">Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-gray-700 bg-slate-800 text-sm text-white outline-none focus:border-sky-500"
            placeholder="••••••••"
          />
        </div>
        {error && (
          <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2.5">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-60 transition"
        >
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
