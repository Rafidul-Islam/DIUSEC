import { useCallback, useEffect, useState } from "react";
import {
  adminDeleteMember,
  adminGetMember,
  adminListMembersPaged,
  adminUpdateMember,
  adminUpdateMemberStatus,
} from "../../lib/api";
import { getAdminSession, getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, StatusBadge, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { btnGhost, btnPrimary, inputCls } from "../../components/admin/classes";

const statuses = ["", "PENDING", "ACTIVE", "REJECTED", "SUSPENDED", "INACTIVE"];

export default function Members() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    department: "",
    institutional_id: "",
    membership_id: "",
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [viewing, setViewing] = useState(null);
  // Display-only hint; the backend re-checks the JWT role on every request.
  const isSuper = getAdminSession()?.role === "SUPER_ADMIN";

  const load = useCallback(() => {
    adminListMembersPaged(getAdminToken(), {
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

  const changeStatus = async (id, next) => {
    setError(null);
    try {
      await adminUpdateMemberStatus(getAdminToken(), id, next);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    }
  };

  // Show the row instantly, then refresh with the full record (profile, timestamps).
  const viewMember = async (m) => {
    setViewing(m);
    setError(null);
    try {
      const { member } = await adminGetMember(getAdminToken(), m.id);
      setViewing(member);
    } catch (err) {
      if (!guard(err)) setError(err.message);
    }
  };

  const openEdit = (m) => {    setEditing(m);
    setForm({
      name: m.name || "",
      email: m.email || "",
      phone: m.phone || "",
      address: m.address || "",
      department: m.department || "",
      institutional_id: m.institutional_id || "",
      membership_id: m.membership_id || "",
    });
  };

  const saveEdit = async () => {
    setSaving(true);
    setError(null);
    try {
      // Full-access edit: contact + identity fields. membership_id is only
      // accepted by the backend for SUPER_ADMIN (403 otherwise); status and
      // password can never change through this endpoint.
      const patch = {
        name: form.name,
        email: form.email || null,
        phone: form.phone || null,
        address: form.address || null,
        department: form.department || null,
        institutional_id: form.institutional_id || null,
      };
      if (isSuper) patch.membership_id = form.membership_id || null;
      await adminUpdateMember(getAdminToken(), editing.id, patch);
      setEditing(null);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (m) => {
    if (
      !window.confirm(
        `Permanently delete ${m.name} (${m.membership_id})?\n\nThis cannot be undone. Their applications stay in history; their membership ID will never be reused.`
      )
    ) {
      return;
    }
    setDeleting(m.id);
    setError(null);
    try {
      await adminDeleteMember(getAdminToken(), m.id);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setDeleting(null);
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
            placeholder="Search name / email / membership ID..."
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
          <p className="text-sm text-gray-500">No members found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">Membership ID</th>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 font-mono text-sky-300 text-xs">
                      {m.membership_id}
                    </td>
                    <td className="py-2.5 pr-4 text-white font-medium">{m.name}</td>
                    <td className="py-2.5 pr-4 text-gray-300">{m.email}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge value={m.status} />
                    </td>
                    <td className="py-2.5 flex gap-2 flex-wrap">
                      <button className={btnGhost} onClick={() => viewMember(m)}>
                        View
                      </button>
                      <button className={btnGhost} onClick={() => openEdit(m)}>
                        Edit
                      </button>
                      {m.status !== "SUSPENDED" && (
                        <button className={btnGhost} onClick={() => changeStatus(m.id, "SUSPENDED")}>
                          Suspend
                        </button>
                      )}
                      {m.status !== "INACTIVE" && (
                        <button className={btnGhost} onClick={() => changeStatus(m.id, "INACTIVE")}>
                          Deactivate
                        </button>
                      )}
                      {m.status !== "ACTIVE" && (
                        <button className={btnGhost} onClick={() => changeStatus(m.id, "ACTIVE")}>
                          Activate
                        </button>
                      )}
                      {isSuper && (
                        <button
                          className="h-9 px-3 rounded-xl border border-red-900 text-red-400 text-sm hover:bg-red-950 transition disabled:opacity-50"
                          disabled={deleting === m.id}
                          onClick={() => removeMember(m)}
                          title="Permanently delete (SUPER_ADMIN only, audited)"
                        >
                          {deleting === m.id ? "Deleting..." : "Delete"}
                        </button>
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

      {editing && (
        <Card>
          <div className="flex justify-between items-center mb-1">
            <h3 className="font-bold text-white">Edit member</h3>
            <button className={btnGhost} onClick={() => setEditing(null)}>
              Close
            </button>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Status changes live under Suspend / Deactivate / Activate above — never here.
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            {["name", "email", "phone", "address", "department", "institutional_id"].map((k) => (
              <div key={k} className="flex flex-col gap-1.5">
                <label className="text-xs text-gray-500">
                  {k === "institutional_id" ? "institutional ID" : k}
                </label>
                <input
                  className={inputCls}
                  value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                />
              </div>
            ))}
            {isSuper ? (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label className="text-xs text-gray-500">
                  membership ID <span className="text-amber-400">(SUPER_ADMIN only — must look like CLUB-2026-0001)</span>
                </label>
                <input
                  className={`${inputCls} font-mono`}
                  value={form.membership_id}
                  onChange={(e) => setForm({ ...form, membership_id: e.target.value })}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label className="text-xs text-gray-500">membership ID (read-only)</label>
                <input className={`${inputCls} font-mono opacity-60`} value={form.membership_id} readOnly />
              </div>
            )}
          </div>
          <button
            className={`${btnPrimary} mt-4`}
            disabled={saving}
            onClick={saveEdit}
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </Card>
      )}

      {viewing && <MemberInfo member={viewing} onClose={() => setViewing(null)} onEdit={() => { openEdit(viewing); setViewing(null); }} />}
    </div>
  );
}

function InfoItem({ label, children, mono = false }) {
  return (
    <div className="rounded-xl bg-slate-950/60 border border-gray-800 px-4 py-3">
      <p className="text-[11px] uppercase tracking-wider text-gray-500 mb-1">{label}</p>
      <div className={`text-sm text-white break-words ${mono ? "font-mono" : ""}`}>
        {children ?? <span className="text-gray-600">—</span>}
      </div>
    </div>
  );
}

function fmtDate(v) {
  if (!v) return null;
  try {
    return new Date(v).toLocaleString();
  } catch {
    return String(v);
  }
}

function MemberInfo({ member, onClose, onEdit }) {
  const profileKeys = member.profile && typeof member.profile === "object" ? Object.keys(member.profile) : [];
  return (
    <Card>
      <div className="flex justify-between items-center mb-1">
        <h3 className="font-bold text-white">Member info</h3>
        <button className={btnGhost} onClick={onClose}>
          Close
        </button>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        Full record as stored — <span className="font-mono">{member.id}</span>
      </p>
      <div className="flex items-center gap-3 mb-4">
        <span className="font-mono text-sky-300">{member.membership_id}</span>
        <StatusBadge value={member.status} />
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <InfoItem label="Name">{member.name}</InfoItem>
        <InfoItem label="Email">{member.email}</InfoItem>
        <InfoItem label="Phone">{member.phone}</InfoItem>
        <InfoItem label="Institutional ID" mono>{member.institutional_id}</InfoItem>
        <InfoItem label="Department">{member.department}</InfoItem>
        <InfoItem label="Address">{member.address}</InfoItem>
        <InfoItem label="Member since">{fmtDate(member.created_at)}</InfoItem>
        <InfoItem label="Last updated">{fmtDate(member.updated_at)}</InfoItem>
        <InfoItem label="Status"><StatusBadge value={member.status} /></InfoItem>
      </div>
      <div className="mt-3 rounded-xl bg-slate-950/60 border border-gray-800 px-4 py-3">
        <p className="text-[11px] uppercase tracking-wider text-gray-500 mb-2">
          Application profile {profileKeys.length > 0 && `(${profileKeys.length} fields)`}
        </p>
        {profileKeys.length === 0 ? (
          <p className="text-sm text-gray-600">No extra profile data.</p>
        ) : (
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
            {profileKeys.map((k) => (
              <div key={k} className="text-sm flex gap-2">
                <dt className="text-gray-500 shrink-0">{k}:</dt>
                <dd className="text-slate-200 break-words">
                  {Array.isArray(member.profile[k])
                    ? member.profile[k].join(", ") || "—"
                    : String(member.profile[k] ?? "—")}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <button className={`${btnPrimary} mt-4`} onClick={onEdit}>
        Edit this member
      </button>
    </Card>
  );
}
