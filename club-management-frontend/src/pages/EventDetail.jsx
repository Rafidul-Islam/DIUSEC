import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getEvent } from "../lib/api";

function fmt(dt) {
  if (!dt) return null;
  try {
    return new Date(dt).toLocaleString();
  } catch {
    return dt;
  }
}

export default function EventDetail() {
  const { id } = useParams();
  // Remounts per id (see EventDetailRoute in App.jsx), so initial state
  // covers loading and the effect below never sets state synchronously.
  const [event, setEvent] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getEvent(id)
      .then((evt) => {
        if (!cancelled) setEvent(evt);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const loading = event === null && error === null;

  return (
    <div className="mx-auto max-w-[800px] px-6 py-14 bg-white dark:bg-slate-950 min-h-screen">
      <Link to="/events" className="text-sm text-sky-600 hover:underline">
        ← All events
      </Link>
      {loading ? (
        <p className="mt-8 text-slate-500">Loading event...</p>
      ) : error ? (
        <div className="mt-8 space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Event not found
          </h1>
          <p className="text-sm text-slate-500">{error}</p>
        </div>
      ) : (
        <article className="mt-6 space-y-5">
          {event.banner_url && (
            <img
              src={event.banner_url}
              alt=""
              className="w-full max-h-[420px] object-cover rounded-[2rem]"
            />
          )}
          <div className="space-y-2">
            {(event.event_date || event.start_time) && (
              <p className="text-sm uppercase tracking-[0.3em] text-sky-600">
                {event.event_date || fmt(event.start_time)}
              </p>
            )}
            <h1 className="text-4xl font-semibold text-slate-950 dark:text-white">
              {event.title}
            </h1>
            {event.location && (
              <p className="text-slate-500">📍 {event.location}</p>
            )}
            {event.start_time && (
              <p className="text-sm text-slate-500">
                🕒 {fmt(event.start_time)}
                {event.end_time ? ` — ${fmt(event.end_time)}` : ""}
              </p>
            )}
          </div>
          <p className="text-slate-600 leading-8 dark:text-slate-300 whitespace-pre-line">
            {event.description}
          </p>
          {event.registration_info &&
            Object.keys(event.registration_info).length > 0 && (
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Registration info
                </p>
                <pre className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  {JSON.stringify(event.registration_info, null, 2)}
                </pre>
              </div>
            )}
        </article>
      )}
    </div>
  );
}
