import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { wings, wingDetails } from "../data/clubData";

function WingGalleryCarousel({ images, title, icon }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = images.length;

  useEffect(() => {
    if (paused || count <= 1) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % count), 4000);
    return () => clearInterval(t);
  }, [paused, count]);

  // New wing → restart from the first slide (parent passes key={wingId}).
  if (count === 0) return null;
  const go = (dir) => setIndex((i) => (i + dir + count) % count);

  return (
    <div className="mt-8 overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-soft dark:border-slate-700/80 dark:bg-slate-900">
      <div className="flex items-center justify-between px-8 pt-7">
        <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
          Wing Gallery
        </h3>
        <div className="flex items-center gap-2">
          <button
            onClick={() => go(-1)}
            aria-label="Previous photo"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-lg text-slate-600 transition hover:border-sky-500 hover:text-sky-500 dark:border-slate-700 dark:text-slate-300"
          >
            ←
          </button>
          <button
            onClick={() => go(1)}
            aria-label="Next photo"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-lg text-slate-600 transition hover:border-sky-500 hover:text-sky-500 dark:border-slate-700 dark:text-slate-300"
          >
            →
          </button>
        </div>
      </div>
      <div
        className="px-8 pb-3 pt-5"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="relative overflow-hidden rounded-[1.5rem]">
          <div
            className="flex transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {images.map((src, i) => (
              <figure
                key={src}
                className="relative h-64 w-full shrink-0 bg-gradient-to-br from-sky-600 via-blue-500 to-cyan-400 md:h-80"
              >
                <span
                  aria-hidden
                  className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-white"
                >
                  <span className="text-5xl">{icon}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/80">
                    Gallery {i + 1}
                  </span>
                </span>
                <img
                  src={src}
                  alt={`${title} gallery photo ${i + 1}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </figure>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 py-4">
          {images.map((src, i) => (
            <button
              key={src}
              onClick={() => setIndex(i)}
              aria-label={`Go to photo ${i + 1}`}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === index
                  ? "w-8 bg-sky-500"
                  : "w-2 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600"
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function WingPage() {
  const { wingId } = useParams();
  const wing = useMemo(
    () => wings.find((item) => item.id === wingId),
    [wingId],
  );
  const details = wingDetails[wingId];
  const allMembers = details?.members ?? [];
  const galleryImages = [1, 2, 3, 4, 5, 6].map(
    (n) => `https://picsum.photos/seed/${wingId}-${n}/1200/600`,
  );
  const getPositionRank = (position = "") => {
    const p = position.toLowerCase();
    if (p.includes("deputy")) return 1;
    if (p.includes("secretary")) return 0;
    if (p.includes("senior executive")) return 2;
    if (p.includes("executive")) return 3;
    return 4;
  };
  const sortedMembers = [...allMembers].sort((a, b) => {
    const rankDiff = getPositionRank(a.position) - getPositionRank(b.position);
    if (rankDiff !== 0) return rankDiff;
    return (a.name || "").localeCompare(b.name || "");
  });
  // Wing details show a fixed lineup: 1 Secretary, 1 Deputy Secretary and
  // the top 3 contributors (executives). The rest are not listed here.
  const secretaryMembers = sortedMembers
    .filter(
      (member) =>
        /secretary/i.test(member.position || "") &&
        !/deputy/i.test(member.position || ""),
    )
    .slice(0, 1);
  const deputyMembers = sortedMembers
    .filter((member) => /deputy/i.test(member.position || ""))
    .slice(0, 1);
  const topContributors = sortedMembers
    .filter((member) => /executive/i.test(member.position || ""))
    .slice(0, 3);

  if (!wing || !details) {
    return (
      <section className="mx-auto max-w-[1200px] px-6 py-20 sm:px-10 lg:px-16">
        <h1 className="text-4xl font-semibold text-slate-950 dark:text-white">
          Wing not found
        </h1>
        <p className="mt-4 text-slate-600 dark:text-slate-400">
          Please return to the wings page to select a different department.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex rounded-full bg-sky-600 px-6 py-3 text-white transition hover:bg-sky-500"
        >
          Back Home
        </Link>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1200px] px-6 py-20 sm:px-10 lg:px-16">
      <div className="rounded-[2rem] bg-gradient-to-r from-sky-600 via-blue-500 to-cyan-400 px-8 py-14 text-white shadow-soft">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-sky-100">
              Wing Overview
            </p>
            <h1 className="mt-4 text-5xl font-semibold">{wing.name}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-sky-100/90">
              {details.banner}
            </p>
          </div>
          <span className="inline-flex rounded-full bg-white/15 px-5 py-3 text-sm font-semibold uppercase tracking-[0.3em] text-white">
            {wing.icon}
          </span>
        </div>
      </div>

      <div className="mt-12 grid gap-8 xl:grid-cols-[0.9fr_0.7fr]">
        <div className="space-y-10">
          <div className="rounded-[2rem] border border-slate-200/80 bg-white p-8 shadow-soft dark:border-slate-700/80 dark:bg-slate-900">
            <h2 className="text-3xl font-semibold text-slate-950 dark:text-white">
              About this Wing
            </h2>
            <p className="mt-4 text-slate-600 leading-8 dark:text-slate-400">
              {details.about}
            </p>
          </div>

          <div className="grid gap-6">
            <div className="rounded-[2rem] border border-slate-200/80 bg-white p-8 shadow-soft dark:border-slate-700/80 dark:bg-slate-900">
              <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
                Technologies Used
              </h3>
              <ul className="mt-5 space-y-3 text-slate-600 dark:text-slate-400">
                {wing.technologies.map((tech) => (
                  <li key={tech} className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                    {tech}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[2rem] border border-slate-200/80 bg-white p-8 shadow-soft dark:border-slate-700/80 dark:bg-slate-900">
              <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
                Projects
              </h3>
              <ul className="mt-5 space-y-3 text-slate-600 dark:text-slate-400">
                {details.projects.map((project) => (
                  <li
                    key={project}
                    className="rounded-3xl bg-slate-50 px-4 py-3 dark:bg-slate-800"
                  >
                    {project}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <div className="rounded-[2rem] border border-slate-200/80 bg-white p-8 shadow-soft dark:border-slate-700/80 dark:bg-slate-900">
            <h3 className="text-2xl font-semibold text-slate-950 dark:text-white">
              Team Members
            </h3>
            <div className="mt-5 space-y-6 text-slate-600 dark:text-slate-400">
              {secretaryMembers.length > 0 && (
                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-sky-600 dark:text-sky-400">
                    Secretary
                  </p>
                  <div className="space-y-3">
                    {secretaryMembers.map((member) => (
                      <div
                        key={member.name}
                        className="rounded-3xl bg-slate-50 px-4 py-3 dark:bg-slate-800"
                      >
                        <a
                          href={member.profile}
                          className="font-semibold text-slate-950 dark:text-white"
                        >
                          {member.name}
                        </a>
                        {member.position && (
                          <p className="text-sm text-slate-600 dark:text-slate-400">
                            {member.position}
                          </p>
                        )}
                        {member.batch && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.batch}
                          </p>
                        )}
                        {member.studentId && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            ID: {member.studentId}
                          </p>
                        )}
                        {member.email && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.email}
                          </p>
                        )}
                        {member.contact && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.contact}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {deputyMembers.length > 0 && (
                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-sky-600 dark:text-sky-400">
                    Deputy Secretary
                  </p>
                  <div className="space-y-3">
                    {deputyMembers.map((member) => (
                      <div
                        key={member.name}
                        className="rounded-3xl bg-slate-50 px-4 py-3 dark:bg-slate-800"
                      >
                        <a
                          href={member.profile}
                          className="font-semibold text-slate-950 dark:text-white"
                        >
                          {member.name}
                        </a>
                        {member.position && (
                          <p className="text-sm text-slate-600 dark:text-slate-400">
                            {member.position}
                          </p>
                        )}
                        {member.batch && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.batch}
                          </p>
                        )}
                        {member.studentId && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            ID: {member.studentId}
                          </p>
                        )}
                        {member.email && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.email}
                          </p>
                        )}
                        {member.contact && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.contact}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {topContributors.length > 0 && (
                <div>
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-sky-600 dark:text-sky-400">
                    Top Contributors
                  </p>
                  <div className="space-y-3">
                    {topContributors.map((member) => (
                      <div
                        key={member.name}
                        className="rounded-3xl bg-slate-50 px-4 py-3 dark:bg-slate-800"
                      >
                        <a
                          href={member.profile}
                          className="font-semibold text-slate-950 dark:text-white"
                        >
                          {member.name}
                        </a>
                        {member.position && (
                          <p className="text-sm text-slate-600 dark:text-slate-400">
                            {member.position}
                          </p>
                        )}
                        {member.batch && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.batch}
                          </p>
                        )}
                        {member.studentId && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            ID: {member.studentId}
                          </p>
                        )}
                        {member.email && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.email}
                          </p>
                        )}
                        {member.contact && (
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            {member.contact}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <WingGalleryCarousel key={wingId} images={galleryImages} title={wing.name} icon={wing.icon} />
    </section>
  );
}
