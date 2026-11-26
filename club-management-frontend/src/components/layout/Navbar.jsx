import { Link, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import logo from "/diusec.jpg";

const routeItems = [
  { label: "Home", href: "/", type: "route" },
  { label: "Magazine", href: "/magazine", type: "route" },
  { label: "Notice Board", href: "/events", type: "route" },
  { label: "Join Us", href: "/registration-form", type: "route" },
];

const exploreItems = [
  { label: "Wings", href: "wings", type: "section" },
  { label: "Events", href: "activities", type: "section" },
  { label: "Committee", href: "team", type: "section" },
  { label: "Contact", href: "footer", type: "section" },
];

const menuItems = [...routeItems, ...exploreItems];

const scrollToSection = (sectionId) => {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
};

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [dropOpen, setDropOpen] = useState(false);
  const dropRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const handleClick = (item) => {
    setOpen(false);
    setDropOpen(false);
    if (item.type === "route") {
      navigate(item.href);
      return;
    }

    const hash = `#${item.href}`;
    if (location.pathname === "/" && location.hash === hash) {
      scrollToSection(item.href);
      return;
    }

    navigate({ pathname: "/", hash });
  };

  // Close the Explore dropdown on outside click / Escape.
  useEffect(() => {
    if (!dropOpen) return;
    const onDown = (e) => {
      if (dropRef.current && !dropRef.current.contains(e.target)) setDropOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setDropOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [dropOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4 lg:px-8">
        {/* Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-2xl bg-sky-600 shadow-md shadow-sky-500/30">
            <img
              src={logo}
              alt="SEC Logo"
              className="h-full w-full object-cover"
            />
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-sky-400">
            DIUSEC
          </p>
        </Link>

        {/* Desktop nav — right-aligned, section links grouped under Explore */}
        <nav className="hidden items-center gap-7 whitespace-nowrap lg:flex">
          {routeItems.map((item) => (
            <button
              key={item.label}
              onClick={() => handleClick(item)}
              className="cursor-pointer border-none bg-transparent p-0 text-sm font-medium text-slate-100 transition hover:text-sky-400"
            >
              {item.label}
            </button>
          ))}
          <div
            ref={dropRef}
            className="relative"
            onMouseEnter={() => setDropOpen(true)}
            onMouseLeave={() => setDropOpen(false)}
          >
            <button
              onClick={() => setDropOpen((o) => !o)}
              aria-expanded={dropOpen}
              aria-haspopup="true"
              className="flex cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-sm font-medium text-slate-100 transition hover:text-sky-400"
            >
              Explore
              <span
                className={`inline-block text-[10px] transition-transform duration-200 ${dropOpen ? "rotate-180" : ""}`}
              >
                ▼
              </span>
            </button>
            {dropOpen && (
              <div className="absolute left-1/2 top-full z-50 w-44 -translate-x-1/2 pt-3">
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-xl shadow-black/40">
                  {exploreItems.map((item) => (
                    <button
                      key={item.label}
                      onClick={() => handleClick(item)}
                      className="block w-full cursor-pointer border-none bg-transparent px-4 py-2.5 text-left text-sm font-medium text-slate-100 transition hover:bg-slate-800 hover:text-sky-400"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Mobile hamburger */}
        <button
          className="flex flex-col gap-1.5 lg:hidden p-2"
          onClick={() => setOpen((o) => !o)}
          aria-label="Toggle menu"
        >
          <span
            className={`block h-0.5 w-6 bg-slate-100 transition-all duration-300 ${open ? "translate-y-2 rotate-45" : ""}`}
          />
          <span
            className={`block h-0.5 w-6 bg-slate-100 transition-all duration-300 ${open ? "opacity-0" : ""}`}
          />
          <span
            className={`block h-0.5 w-6 bg-slate-100 transition-all duration-300 ${open ? "-translate-y-2 -rotate-45" : ""}`}
          />
        </button>
      </div>

      {/* Mobile menu */}
      <div
        className={`lg:hidden overflow-hidden transition-all duration-300 ${open ? "max-h-96" : "max-h-0"}`}
      >
        <nav className="flex flex-col border-t border-slate-800 bg-slate-900 px-6 py-2">
          {menuItems.map((item) => (
            <button
              key={item.label}
              onClick={() => handleClick(item)}
              className="cursor-pointer border-b border-slate-800 bg-transparent py-3 text-left text-sm font-medium text-slate-100 hover:text-sky-400 last:border-none"
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
