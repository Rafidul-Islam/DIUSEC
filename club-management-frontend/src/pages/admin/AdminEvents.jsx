import { useCallback, useEffect, useState } from "react";
import {
  adminCreateEvent,
  adminDeleteEvent,
  adminListEventsPaged,
  adminUpdateEvent,
} from "../../lib/api";
import { getAdminToken } from "../../lib/adminAuth";
import { Card, Pager, StatusBadge, } from "../../components/admin/ui";
import { useAuthGuard } from "../../components/admin/guard";
import { btnGhost, btnPrimary, inputCls } from "../../components/admin/classes";

const statuses = ["", "DRAFT", "PUBLISHED", "ARCHIVED", "CANCELLED"];
const emptyForm = {
  title: "",
  description: "",
  bannerUrl: "",
  eventDate: "",
  location: "",
  status: "DRAFT",
};

export default function AdminEvents() {
  const guard = useAuthGuard();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    adminListEventsPaged(getAdminToken(), { status: status || undefined, page, limit: 10 })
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

  const toPayload = (f) => ({
    title: f.title,
    description: f.description,
    bannerUrl: f.bannerUrl || null,
    eventDate: f.eventDate || null,
    location: f.location || null,
    status: f.status,
  });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await adminUpdateEvent(getAdminToken(), editingId, toPayload(form));
      } else {
        await adminCreateEvent(getAdminToken(), toPayload(form));
      }
      setForm(emptyForm);
      setEditingId(null);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const setStatusOf = async (id, next) => {
    setError(null);
    try {
      await adminUpdateEvent(getAdminToken(), id, { status: next });
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Archive (soft-delete) this event?")) return;
    setError(null);
    try {
      await adminDeleteEvent(getAdminToken(), id);
      load();
    } catch (err) {
      if (!guard(err)) setError(err.message);
    }
  };

  const startEdit = (e) => {
    setEditingId(e.id);
    setForm({
      title: e.title || "",
      description: e.description || "",
      bannerUrl: e.banner_url || "",
      eventDate: e.event_date || "",
      location: e.location || "",
      status: e.status || "DRAFT",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-bold text-white mb-3">
          {editingId ? "Edit event" : "Create event"}
        </h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input className={inputCls} placeholder="Title (min 3 chars)" value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className={inputCls} placeholder="Location" value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <input className={inputCls} placeholder="Banner image URL" value={form.bannerUrl}
            onChange={(e) => setForm({ ...form, bannerUrl: e.target.value })} />
          <div className="flex gap-3">
            <input type="date" className={inputCls} value={form.eventDate}
              onChange={(e) => setForm({ ...form, eventDate: e.target.value })} />
            <select className={inputCls} value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {statuses.filter(Boolean).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <textarea
            className={`${inputCls} h-auto py-2.5 sm:col-span-2`}
            rows={3}
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        {error && <p className="text-sm text-red-400 mt-3">{error}</p>}
        <div className="flex gap-2 mt-3">
          <button className={btnPrimary} disabled={saving} onClick={save}>
            {saving ? "Saving..." : editingId ? "Save changes" : "Create event"}
          </button>
          {editingId && (
            <button
              className={btnGhost}
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </Card>

      <div className="flex gap-3 items-center">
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
      </div>

      <Card>
        {loading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">No events found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500">
                  <th className="py-2 pr-4">Title</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className="border-t border-gray-800">
                    <td className="py-2.5 pr-4 text-white font-medium">{e.title}</td>
                    <td className="py-2.5 pr-4 text-gray-400 text-xs">{e.event_date || "—"}</td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge value={e.status} />
                    </td>
                    <td className="py-2.5 flex gap-2 flex-wrap">
                      <button className={btnGhost} onClick={() => startEdit(e)}>
                        Edit
                      </button>
                      {e.status !== "PUBLISHED" && (
                        <button className={btnGhost} onClick={() => setStatusOf(e.id, "PUBLISHED")}>
                          Publish
                        </button>
                      )}
                      {e.status === "PUBLISHED" && (
                        <button className={btnGhost} onClick={() => setStatusOf(e.id, "DRAFT")}>
                          Unpublish
                        </button>
                      )}
                      {e.status !== "CANCELLED" && e.status !== "ARCHIVED" && (
                        <button className={btnGhost} onClick={() => setStatusOf(e.id, "CANCELLED")}>
                          Cancel
                        </button>
                      )}
                      {e.status !== "ARCHIVED" && (
                        <button className={btnGhost} onClick={() => remove(e.id)}>
                          Archive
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
    </div>
  );
}
