import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listEvents } from "../lib/api";
import { recentActivities } from "../data/clubData";

function formatDate(evt) {
  if (evt.event_date) return evt.event_date;
  if (evt.start_time) return new Date(evt.start_time).toLocaleDateString();
  return "";
}

function EventCard({ evt, fallbackImage }) {
  const image = evt.banner_url || fallbackImage;
  return (
    <Link
      to={`/events/${evt.id}`}
      className="overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-soft transition hover:-translate-y-1 dark:border-slate-700/80 dark:bg-slate-900"
    >
      {image && (
        <div>
          <img className="w-full h-52 object-cover" src={image} alt="" />
        </div>
      )}
      <div className="space-y-3 p-6">
        <p className="text-sm uppercase tracking-[0.3em] text-sky-600 dark:text-sky-400">
          {formatDate(evt)}
        </p>
        <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
          {evt.title}
        </h3>
        <p className="text-slate-600 leading-7 dark:text-slate-400 line-clamp-3">
          {evt.description}
        </p>
        <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
          Read more →
        </p>
        {evt.location && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            📍 {evt.location}
          </p>
        )}
      </div>
    </Link>
  );
}

export default function Events() {
  // `events === null` means loading (set back to null by every filter/page
  // change below, so the effect itself never calls setState synchronously).
  const [events, setEvents] = useState(null);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [upcomingOnly, setUpcomingOnly] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    listEvents({ search: query || undefined, upcoming: upcomingOnly || undefined, page, limit: 9 })
      .then(({ events, meta }) => {
        if (cancelled) return;
        setEvents(events);
        setMeta(meta);
        setOffline(false);
      })
      .catch((err) => {
        if (cancelled) return;
        // Backend unreachable → fall back to bundled highlights.
        setOffline(true);
        setError(err.message);
        setEvents([]);
        setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [query, upcomingOnly, page]);

  const resetList = () => {
    setEvents(null);
    setMeta(null);
    setError(null);
    setOffline(false);
  };

  const shown = offline
    ? recentActivities.map((a, i) => ({
        id: `fallback-${i}`,
        title: a.title,
        description: a.description,
        banner_url: a.image,
        event_date: a.date,
        location: null,
      }))
    : events || [];
  const loading = events === null && !error;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14 sm:px-10 lg:px-16 bg-white dark:bg-slate-950 min-h-screen">
      <div className="space-y-4 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-sky-600">
          Notice Board
        </p>
        <h1 className="text-4xl font-semibold text-slate-950 dark:text-white">
          Events &amp; Notices
        </h1>
        <p className="text-slate-600 dark:text-slate-400">
          Live from the club backend — no redeploy needed when admins publish.
        </p>
      </div>

      <form
        className="mt-10 flex flex-col sm:flex-row gap-3 justify-center items-center"
        onSubmit={(e) => {
          e.preventDefault();
          resetList();
          setPage(1);
          setQuery(search);
        }}
      >
        <input
          className="h-10 w-full sm:w-80 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
          placeholder="Search events..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 accent-sky-600"
            checked={upcomingOnly}
            onChange={(e) => {
              resetList();
              setPage(1);
              setUpcomingOnly(e.target.checked);
            }}
          />
          Upcoming only
        </label>
      </form>

      {offline && (
        <p className="mt-6 text-center text-xs text-amber-600 dark:text-amber-400">
          Backend unreachable ({error}) — showing bundled highlights.
        </p>
      )}

      {loading ? (
        <p className="mt-12 text-center text-slate-500">Loading events...</p>
      ) : shown.length === 0 ? (
        <p className="mt-12 text-center text-slate-500">No events found.</p>
      ) : (
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {shown.map((evt, i) =>
            offline ? (
              <article
                key={evt.id}
                className="overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-slate-900"
              >
                {evt.banner_url && (
                  <img className="w-full h-52 object-cover" src={evt.banner_url} alt="" />
                )}
                <div className="space-y-3 p-6">
                  <p className="text-sm uppercase tracking-[0.3em] text-sky-600 dark:text-sky-400">
                    {evt.event_date}
                  </p>
                  <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
                    {evt.title}
                  </h3>
                  <p className="text-slate-600 leading-7 dark:text-slate-400 line-clamp-3">
                    {evt.description}
                  </p>
                  <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
                    Read more →
                  </p>
                </div>
              </article>
            ) : (
              <EventCard key={evt.id} evt={evt} fallbackImage={recentActivities[i % recentActivities.length]?.image} />
            )
          )}
        </div>
      )}

      {!offline && meta && meta.totalPages > 1 && (
        <div className="mt-10 flex items-center justify-center gap-3">
          <button
            disabled={page <= 1}
            onClick={() => {
              resetList();
              setPage((p) => Math.max(1, p - 1));
            }}
            className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40 text-slate-700 dark:text-slate-200"
          >
            ← Prev
          </button>
          <span className="text-sm text-slate-500">
            Page {meta.page} of {meta.totalPages} ({meta.total} events)
          </span>
          <button
            disabled={page >= meta.totalPages}
            onClick={() => {
              resetList();
              setPage((p) => p + 1);
            }}
            className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40 text-slate-700 dark:text-slate-200"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
