import { useEffect, useState } from "react";
import { adminStats } from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";

function StatCard({ label, value, sub }) {
  return (
    <Card>
      <p className="text-xs uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-3xl font-extrabold text-white mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
    </Card>
  );
}

export default function Dashboard() {
  const guard = useAuthGuard();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    adminStats(getAdminToken())
      .then(setStats)
      .catch((err) => {
        if (!guard(err)) setError(err.message);
      });
  }, [guard]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!stats) return <p className="text-sm text-gray-500">Loading stats...</p>;

  const count = (map, key) => map?.[key] || 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total members" value={stats.totals?.members ?? "—"} sub={`${count(stats.members, "ACTIVE")} active`} />
        <StatCard label="Pending registrations" value={count(stats.registrations, "PENDING")} sub={`${count(stats.registrations, "APPROVED")} approved`} />
        <StatCard label="Upcoming events" value={stats.upcomingEvents ?? "—"} sub={`${count(stats.events, "PUBLISHED")} published`} />
        <StatCard label="Emails failed" value={count(stats.emails, "FAILED")} sub="retry from Email Outbox" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">Members by status</p>
          {Object.entries(stats.members || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm py-1">
              <span className="text-gray-300">{k}</span>
              <span className="text-white font-semibold">{v}</span>
            </div>
          ))}
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">Registrations by status</p>
          {Object.entries(stats.registrations || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm py-1">
              <span className="text-gray-300">{k}</span>
              <span className="text-white font-semibold">{v}</span>
            </div>
          ))}
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">Events by status</p>
          {Object.entries(stats.events || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm py-1">
              <span className="text-gray-300">{k}</span>
              <span className="text-white font-semibold">{v}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
