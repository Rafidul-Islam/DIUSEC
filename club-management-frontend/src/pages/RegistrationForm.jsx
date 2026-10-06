import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { submitRegistration } from "../lib/api";

const X = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
const Plus = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
const Loader2 = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);
const AlertCircle = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);
const Check = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const interestOptions = [
  "Web Development",
  "Mobile Development",
  "AI/ML",
  "Data Science",
  "DevOps",
  "UI/UX Design",
  "Backend Development",
  "Frontend Development",
  "Full Stack",
  "Blockchain",
];

const skillOptions = [
  "HTML/CSS",
  "JavaScript",
  "TypeScript",
  "React",
  "Node.js",
  "Python",
  "Java",
  "C++",
  "Git",
  "SQL",
  "MongoDB",
  "Docker",
  "AWS",
  "None (Beginner)",
];

const STEPS = [
  { id: "personal", n: 1, title: "Personal info", hint: "Who you are" },
  { id: "interests", n: 2, title: "Interests", hint: "What excites you" },
  { id: "skills", n: 3, title: "Skills", hint: "What you know" },
  { id: "social", n: 4, title: "Profiles", hint: "Optional links" },
  { id: "membership", n: 5, title: "Membership", hint: "Fee or member ID" },
  { id: "motivation", n: 6, title: "Motivation", hint: "Why join?" },
];

const inputClass =
  "w-full h-11 px-4 rounded-xl border border-slate-700 bg-slate-800/80 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20";

const inputErrorClass =
  "w-full h-11 px-4 rounded-xl border border-red-500/70 bg-slate-800/80 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-500/20";

const selectClass =
  "w-full h-11 px-4 rounded-xl border border-slate-700 bg-slate-800/80 text-sm text-white outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 appearance-none cursor-pointer";

function Field({ label, required, hint, error, children, count }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-baseline justify-between text-sm font-medium text-slate-300">
        <span>
          {label}
          {required && <span className="text-sky-400 ml-1">*</span>}
        </span>
        {count && <span className="text-xs font-normal text-slate-500">{count}</span>}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-red-400">{error}</p>
      ) : (
        hint && <p className="text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

function Section({ id, step, title, subtitle, complete, children }) {
  return (
    <section id={id} className="scroll-mt-32 rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
      <div className="flex items-center gap-3 mb-6">
        <div
          className={`w-8 h-8 rounded-full text-sm font-bold flex items-center justify-center flex-shrink-0 border transition ${
            complete
              ? "bg-green-500/15 border-green-500/50 text-green-400"
              : "bg-sky-500/10 border-sky-500/40 text-sky-400"
          }`}
        >
          {complete ? <Check className="w-4 h-4" /> : step}
        </div>
        <div>
          <h3 className="text-lg font-bold text-white tracking-tight">{title}</h3>
          {subtitle && <p className="text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function ChipSelector({
  options,
  selected,
  onToggle,
  onAdd,
  customValue,
  onCustomChange,
  placeholder,
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = selected.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onToggle(opt)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border transition-all ${
                active
                  ? "bg-sky-600 border-sky-500 text-white shadow-lg shadow-sky-600/25"
                  : "bg-slate-800/60 border-slate-700 text-slate-300 hover:border-sky-500/60 hover:text-white"
              }`}
            >
              {active && <Check className="w-3.5 h-3.5" />}
              {opt}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          className="flex-1 h-10 px-4 rounded-xl border border-dashed border-slate-700 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-sky-500"
          placeholder={placeholder}
          value={customValue}
          onChange={(e) => onCustomChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onAdd();
            }
          }}
        />
        <button
          type="button"
          onClick={onAdd}
          aria-label="Add custom option"
          className="h-10 w-10 flex-shrink-0 rounded-xl border border-slate-700 text-slate-400 hover:border-sky-500 hover:text-sky-400 flex items-center justify-center transition"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {selected.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Selected ({selected.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {selected.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-sm font-medium bg-sky-500/10 border border-sky-500/30 text-sky-200"
              >
                {item}
                <button
                  type="button"
                  onClick={() => onToggle(item)}
                  aria-label={`Remove ${item}`}
                  className="w-5 h-5 rounded-full hover:bg-red-500/20 hover:text-red-400 text-sky-300/70 flex items-center justify-center transition"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegistrationForm() {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    studentId: "",
    phone: "",
    currentSemester: "",
    currentYear: "",
    githubUrl: "",
    facebookUrl: "",
    whyJoin: "",
    projectIdea: "",
    memberType: "new", // "new" | "existing"
    secMemberId: "",
    transactionId: "",
    method: "",
  });

  const [selectedInterests, setSelectedInterests] = useState([]);
  const [selectedSkills, setSelectedSkills] = useState([]);
  const [customInterest, setCustomInterest] = useState("");
  const [customSkill, setCustomSkill] = useState("");

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  };

  const toggleIn = (list, setList) => (v) =>
    setList((prev) => (prev.includes(v) ? prev.filter((i) => i !== v) : [...prev, v]));
  const toggleInterest = toggleIn(selectedInterests, setSelectedInterests);
  const toggleSkill = toggleIn(selectedSkills, setSelectedSkills);

  const addCustom = (value, setValue, list, setList) => {
    const v = value.trim();
    if (v && !list.includes(v)) setList([...list, v]);
    setValue("");
  };

  const done = useMemo(() => {
    const personal =
      formData.fullName.trim().length >= 2 &&
      EMAIL_RE.test(formData.email.trim()) &&
      formData.studentId.trim().length > 0 &&
      formData.currentSemester !== "";
    const membership =
      formData.memberType === "existing"
        ? formData.secMemberId.trim().length > 0
        : formData.transactionId.trim().length > 0 && formData.method !== "";
    return {
      personal,
      interests: selectedInterests.length > 0,
      skills: selectedSkills.length > 0,
      social: true,
      membership,
      motivation: formData.whyJoin.trim().length >= 10,
    };
  }, [formData, selectedInterests, selectedSkills]);

  const doneCount = Object.values(done).filter(Boolean).length;

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const validate = () => {
    const errs = {};
    if (formData.fullName.trim().length < 2) errs.fullName = "Enter your full name.";
    if (!EMAIL_RE.test(formData.email.trim())) errs.email = "Enter a valid email address.";
    if (!formData.studentId.trim()) errs.studentId = "Student ID is required.";
    if (formData.phone.trim() && formData.phone.trim().length < 6)
      errs.phone = "Phone looks too short.";
    if (!formData.currentSemester) errs.currentSemester = "Pick your semester.";
    if (!selectedInterests.length) errs.interests = "Pick at least one interest.";
    if (!selectedSkills.length) errs.skills = "Pick at least one skill.";
    if (formData.memberType === "existing" && !formData.secMemberId.trim())
      errs.secMemberId = "Enter your SEC membership ID.";
    if (formData.memberType === "new") {
      if (!formData.transactionId.trim()) errs.transactionId = "Transaction ID is required.";
      if (!formData.method) errs.method = "Choose a payment method.";
    }
    if (formData.whyJoin.trim().length < 10)
      errs.whyJoin = "Tell us a little more (min 10 characters).";
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      const firstSection =
        errs.fullName || errs.email || errs.studentId || errs.phone || errs.currentSemester
          ? "personal"
          : errs.interests
            ? "interests"
            : errs.skills
              ? "skills"
              : errs.secMemberId || errs.transactionId || errs.method
                ? "membership"
                : "motivation";
      scrollTo(firstSection);
      return;
    }

    setIsLoading(true);
    setSubmitError(null);
    try {
      // Backend contract: POST /api/registrations
      // { name, email, phone?, institutionalId, profile? } → 201 { id, status: "PENDING" }
      const payload = {
        name: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim() || null,
        institutionalId: formData.studentId.trim(),
        profile: {
          currentSemester: formData.currentSemester || null,
          batch: formData.currentYear || null,
          interests: selectedInterests,
          skills: selectedSkills,
          githubUrl: formData.githubUrl || null,
          facebookUrl: formData.facebookUrl || null,
          whyJoin: formData.whyJoin || null,
          projectIdea: formData.projectIdea || null,
          transactionId: formData.transactionId || null,
          paymentMethod: formData.method || null,
          existingSecMemberId:
            formData.memberType === "existing" ? formData.secMemberId.trim() : null,
        },
      };

      const registration = await submitRegistration(payload);
      navigate("/register/success", { state: { registration } });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "An error occurred");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsLoading(false);
    }
  };

  const cls = (name) => (fieldErrors[name] ? inputErrorClass : inputClass);

  return (
    <div className="min-h-screen bg-slate-950 py-10 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Hero */}
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-sky-400 bg-sky-500/10 border border-sky-500/30 px-3 py-1 rounded-full mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 inline-block" />
            Software Engineering Club — Application
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Join the club in minutes
          </h1>
          <p className="text-sm text-slate-400 mt-2">
            {doneCount} of {STEPS.length} sections complete — fields marked{" "}
            <span className="text-sky-400">*</span> are required.
          </p>
          {/* Progress bar */}
          <div className="h-1.5 mt-4 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-500 transition-all duration-500"
              style={{ width: `${(doneCount / STEPS.length) * 100}%` }}
            />
          </div>
          {/* Mobile step pills */}
          <div className="flex lg:hidden gap-2 mt-4 overflow-x-auto pb-1">
            {STEPS.map((s) => {
              const ok = done[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollTo(s.id)}
                  className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                    ok
                      ? "bg-green-500/10 border-green-500/40 text-green-300"
                      : "border-slate-700 text-slate-400"
                  }`}
                >
                  {ok ? <Check className="w-3 h-3" /> : <span>{s.n}</span>}
                  {s.title}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid lg:grid-cols-[1fr_260px] gap-6 mt-8 items-start">
          {/* Form column */}
          <form onSubmit={handleSubmit} noValidate className="space-y-5 min-w-0">
            {/* 1 — Personal */}
            <Section
              id="personal"
              step={1}
              title="Personal information"
              subtitle="We use this to identify your application."
              complete={done.personal}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Full name" required error={fieldErrors.fullName}>
                  <input
                    name="fullName"
                    className={cls("fullName")}
                    placeholder="Akash Kundu"
                    value={formData.fullName}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field label="University email" required error={fieldErrors.email}>
                  <input
                    name="email"
                    type="email"
                    className={cls("email")}
                    placeholder="251-35-100@diu.edu.bd"
                    value={formData.email}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field label="Student ID" required error={fieldErrors.studentId}>
                  <input
                    name="studentId"
                    className={cls("studentId")}
                    placeholder="251-35-100"
                    value={formData.studentId}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field
                  label="WhatsApp number"
                  hint="Optional — for event updates."
                  error={fieldErrors.phone}
                >
                  <input
                    name="phone"
                    type="tel"
                    className={cls("phone")}
                    placeholder="+880 1XXX-XXXXXX"
                    value={formData.phone}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field label="Current semester" required error={fieldErrors.currentSemester}>
                  <select
                    className={`${fieldErrors.currentSemester ? inputErrorClass : selectClass}`}
                    value={formData.currentSemester}
                    onChange={(e) =>
                      setFormData({ ...formData, currentSemester: e.target.value })
                    }
                  >
                    <option value="" disabled>
                      Select semester
                    </option>
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i + 1} value={String(i + 1)}>
                        {i + 1}
                        {["st", "nd", "rd"][i] ?? "th"} Semester
                      </option>
                    ))}
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="Batch" hint="Optional, e.g. 39">
                  <input
                    name="currentYear"
                    type="number"
                    min="1"
                    className={inputClass}
                    placeholder="39"
                    value={formData.currentYear}
                    onChange={handleInputChange}
                  />
                </Field>
              </div>
            </Section>

            {/* 2 — Interests */}
            <Section
              id="interests"
              step={2}
              title="Areas of interest"
              subtitle="Select all that apply, or add your own."
              complete={done.interests}
            >
              <ChipSelector
                options={interestOptions}
                selected={selectedInterests}
                onToggle={toggleInterest}
                onAdd={() =>
                  addCustom(customInterest, setCustomInterest, selectedInterests, setSelectedInterests)
                }
                customValue={customInterest}
                onCustomChange={setCustomInterest}
                placeholder="Add a custom interest + Enter"
              />
              {fieldErrors.interests && (
                <p className="text-xs text-red-400 mt-3">{fieldErrors.interests}</p>
              )}
            </Section>

            {/* 3 — Skills */}
            <Section
              id="skills"
              step={3}
              title="Current skills"
              subtitle="Beginners welcome — pick None (Beginner) if just starting out."
              complete={done.skills}
            >
              <ChipSelector
                options={skillOptions}
                selected={selectedSkills}
                onToggle={toggleSkill}
                onAdd={() =>
                  addCustom(customSkill, setCustomSkill, selectedSkills, setSelectedSkills)
                }
                customValue={customSkill}
                onCustomChange={setCustomSkill}
                placeholder="Add a custom skill + Enter"
              />
              {fieldErrors.skills && (
                <p className="text-xs text-red-400 mt-3">{fieldErrors.skills}</p>
              )}
            </Section>

            {/* 4 — Social */}
            <Section
              id="social"
              step={4}
              title="Social profiles"
              subtitle="Optional — helps us see your work."
              complete
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="GitHub">
                  <input
                    name="githubUrl"
                    type="url"
                    className={inputClass}
                    placeholder="https://github.com/username"
                    value={formData.githubUrl}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field label="Facebook">
                  <input
                    name="facebookUrl"
                    type="url"
                    className={inputClass}
                    placeholder="https://facebook.com/username"
                    value={formData.facebookUrl}
                    onChange={handleInputChange}
                  />
                </Field>
              </div>
            </Section>

            {/* 5 — Membership */}
            <Section
              id="membership"
              step={5}
              title="Membership"
              subtitle="New here? Pay the one-time fee. Already a member? Enter your ID."
              complete={done.membership}
            >
              <div className="grid sm:grid-cols-2 gap-3 mb-5">
                {[
                  { value: "new", title: "New member", desc: "Pay fee via bKash / Nagad" },
                  { value: "existing", title: "Already a member", desc: "I have an SEC member ID" },
                ].map((opt) => {
                  const active = formData.memberType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormData({ ...formData, memberType: opt.value })}
                      aria-pressed={active}
                      className={`text-left p-4 rounded-2xl border transition ${
                        active
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-700 bg-slate-800/40 hover:border-slate-500"
                      }`}
                    >
                      <p className={`text-sm font-bold ${active ? "text-sky-300" : "text-white"}`}>
                        {opt.title}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {formData.memberType === "existing" ? (
                <Field label="SEC membership ID" required error={fieldErrors.secMemberId}>
                  <input
                    name="secMemberId"
                    className={cls("secMemberId")}
                    placeholder="e.g. CLUB-2025-0042"
                    value={formData.secMemberId}
                    onChange={handleInputChange}
                  />
                </Field>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-sky-500/5 border border-sky-500/20 rounded-2xl">
                    <p className="text-xs font-semibold text-sky-400 uppercase tracking-wider mb-2">
                      Send membership fee to
                    </p>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-300">
                      <span>
                        <span className="font-bold text-white">01611988305</span>{" "}
                        <span className="text-slate-500">· bKash</span>
                      </span>
                      <span>
                        <span className="font-bold text-white">01303090993</span>{" "}
                        <span className="text-slate-500">· Nagad</span>
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Transaction ID" required error={fieldErrors.transactionId}>
                      <input
                        name="transactionId"
                        className={cls("transactionId")}
                        placeholder="e.g. 9HX7K2LMNQ"
                        value={formData.transactionId}
                        onChange={handleInputChange}
                      />
                    </Field>
                    <Field label="Payment method" required error={fieldErrors.method}>
                      <select
                        className={fieldErrors.method ? inputErrorClass : selectClass}
                        value={formData.method}
                        onChange={(e) => setFormData({ ...formData, method: e.target.value })}
                      >
                        <option value="" disabled>
                          Select method
                        </option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                      </select>
                    </Field>
                  </div>
                </div>
              )}
            </Section>

            {/* 6 — Motivation */}
            <Section
              id="motivation"
              step={6}
              title="Tell us more"
              subtitle="A sentence or two is enough."
              complete={done.motivation}
            >
              <div className="space-y-4">
                <Field
                  label="Why do you want to join?"
                  required
                  error={fieldErrors.whyJoin}
                  count={`${formData.whyJoin.length} chars`}
                >
                  <textarea
                    name="whyJoin"
                    className={`${fieldErrors.whyJoin ? inputErrorClass : inputClass} h-auto py-3`}
                    rows={4}
                    placeholder="Your motivation, goals, what you hope to learn..."
                    value={formData.whyJoin}
                    onChange={handleInputChange}
                  />
                </Field>
                <Field
                  label="Any project ideas in mind?"
                  hint="Optional — anything you'd love to build."
                  count={formData.projectIdea ? `${formData.projectIdea.length} chars` : null}
                >
                  <textarea
                    name="projectIdea"
                    className={`${inputClass} h-auto py-3`}
                    rows={3}
                    placeholder="An app, a robot, a game..."
                    value={formData.projectIdea}
                    onChange={handleInputChange}
                  />
                </Field>
              </div>
            </Section>

            {/* Submit */}
            <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8 space-y-4">
              <div className="flex items-start gap-3 text-sm text-slate-400">
                <span className="text-sky-400 font-bold">→</span>
                <p>
                  After submitting you'll get a <span className="text-white font-medium">reference ID</span> and
                  a confirmation email. Track your application anytime from{" "}
                  <span className="text-sky-400">Check status</span>.
                </p>
              </div>
              {submitError && (
                <div className="flex items-start gap-2.5 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-2xl">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-sm font-medium text-red-300">{submitError}</p>
                </div>
              )}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white text-sm font-bold flex items-center justify-center gap-2 hover:from-sky-500 hover:to-blue-500 disabled:opacity-60 disabled:cursor-not-allowed transition shadow-lg shadow-sky-600/20"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting application...
                  </>
                ) : (
                  `Submit application · ${doneCount}/${STEPS.length} sections ready`
                )}
              </button>
            </div>
          </form>

          {/* Sidebar */}
          <aside className="hidden lg:block sticky top-24 space-y-4">
            <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Your progress
              </p>
              <ol className="space-y-1">
                {STEPS.map((s) => {
                  const ok = done[s.id];
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => scrollTo(s.id)}
                        className="w-full flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-slate-800/60 transition text-left"
                      >
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 border ${
                            ok
                              ? "bg-green-500/15 border-green-500/50 text-green-400"
                              : "border-slate-700 text-slate-500"
                          }`}
                        >
                          {ok ? <Check className="w-3.5 h-3.5" /> : s.n}
                        </span>
                        <span>
                          <span className={`block text-sm font-medium ${ok ? "text-white" : "text-slate-400"}`}>
                            {s.title}
                          </span>
                          <span className="block text-xs text-slate-500">{s.hint}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
            <div className="rounded-3xl border border-sky-500/20 bg-sky-500/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-400 mb-2">
                What happens next?
              </p>
              <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside">
                <li>Submit — get a reference ID instantly</li>
                <li>Admins review your application</li>
                <li>Approved? You get a membership ID by email</li>
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
