import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listEvents } from "../../lib/api";
import { recentActivities } from "../../data/clubData";

function toCard(evt, i) {
  return {
    key: evt.id ?? `live-${i}`,
    link: evt.id ? `/events/${evt.id}` : null,
    image: evt.banner_url || recentActivities[i % recentActivities.length]?.image,
    date: evt.event_date || (evt.start_time ? new Date(evt.start_time).toLocaleDateString() : ""),
    title: evt.title,
    description: evt.description,
  };
}

export default function RecentActivitiesSection() {
  const [cards, setCards] = useState(null);

  useEffect(() => {
    let cancelled = false;
    listEvents({ page: 1, limit: 3 })
      .then(({ events }) => {
        if (cancelled || !events.length) return;
        setCards(events.map(toCard));
      })
      .catch(() => {
        // Backend unreachable → keep bundled highlights below.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const shown =
    cards ||
    recentActivities.map((activity) => ({
      key: activity.title,
      link: "/events",
      image: activity.image,
      date: activity.date,
      title: activity.title,
      description: activity.description,
    }));

  return (
    <section
      id="activities"
      className="mx-auto max-w-[1200px] px-6 pb-20 sm:px-10 lg:px-16 bg-white dark:bg-slate-950"
    >
      <div className="space-y-4 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-sky-600">
          Recent Activities
        </p>
        <h2 className="text-4xl font-semibold text-slate-950 dark:text-white">
          What the club delivered this semester.
        </h2>
        <Link
          to="/events"
          className="inline-block text-sm font-medium text-sky-600 hover:underline"
        >
          View notice board →
        </Link>
      </div>
      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {shown.map((activity) => {
          const inner = (
            <>
              <div>
                <img
                  className="w-full h-52 object-cover"
                  src={activity.image}
                  alt=""
                />
              </div>
              <div className="space-y-4 p-6">
                <p className="text-sm uppercase tracking-[0.3em] text-sky-600 dark:text-sky-400">
                  {activity.date}
                </p>
                <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
                  {activity.title}
                </h3>
                <p className="text-slate-600 leading-7 dark:text-slate-400 line-clamp-3">
                  {activity.description}
                </p>
                {activity.link && (
                  <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
                    Read more →
                  </p>
                )}
              </div>
            </>
          );
          const cls =
            "overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-soft transition hover:-translate-y-1 dark:border-slate-700/80 dark:bg-slate-900";
          return activity.link ? (
            <Link key={activity.key} to={activity.link} className={cls}>
              {inner}
            </Link>
          ) : (
            <article key={activity.key} className={cls}>
              {inner}
            </article>
          );
        })}
      </div>
    </section>
  );
}
