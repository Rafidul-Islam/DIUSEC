import { Link, Navigate, NavLink, Outlet, useNavigate } from "react-router-dom";
import { clearAdminToken, getAdminSession, getAdminToken } from "../../lib/adminAuth";

const links = [
  { to: "/admin", label: "Overview", end: true },
  { to: "/admin/registrations", label: "Registrations" },
  { to: "/admin/members", label: "Members" },
  { to: "/admin/events", label: "Events" },
  { to: "/admin/payments", label: "Payments" },
  { to: "/admin/emails", label: "Email Outbox" },
  { to: "/admin/audit", label: "Audit Log" },
];

export function RequireAdmin({ children }) {
  const session = getAdminSession();
  if (!session || !getAdminToken()) {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
}

export default function AdminLayout() {
  const navigate = useNavigate();
  const session = getAdminSession();

  const logout = () => {
    clearAdminToken();
    navigate("/admin/login");
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-sky-500">
              DIU SEC · Admin
            </p>
            <h1 className="text-2xl font-extrabold text-white">Dashboard</h1>
            {session && (
              <p className="text-xs text-gray-500 mt-1">
                {session.email} · {session.role}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Link
              to="/"
              className="h-9 px-4 rounded-xl border border-gray-700 text-sm inline-flex items-center hover:border-sky-500 transition"
            >
              ← Site
            </Link>
            <button
              onClick={logout}
              className="h-9 px-4 rounded-xl border border-red-900 text-red-400 text-sm hover:bg-red-950 transition"
            >
              Log out
            </button>
          </div>
        </div>

        <nav className="flex gap-2 flex-wrap mb-8">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `h-9 px-4 rounded-xl text-sm inline-flex items-center border transition ${
                  isActive
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "border-gray-800 text-gray-300 hover:border-sky-500"
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <Outlet />
      </div>
    </div>
  );
}
