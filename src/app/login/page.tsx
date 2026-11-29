"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TechBeezLogo } from "@/components/logo";
import { Button, Field, Input } from "@/components/ui";
import { takeFlash, useAuth } from "@/lib/auth";
import { IMG, photoCredit } from "@/lib/images";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { ROLES } from "@/lib/nav";
import { useUi } from "@/lib/store";

// Demo accounts (also documented in README.md). Remove this list for a production build.
const DEMO_PASSWORD = "TechBeez@2026";

export default function LoginPage() {
  const router = useRouter();
  const { lang, setLang } = useUi();
  const login = useAuth((s) => s.login);
  const users = useAuth((s) => s.users);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);
  const B = (en: string, bn: string) => (lang === "bn" ? bn : en);

  useEffect(() => {
    // one-shot message after sign-out / session expiry
    const m = takeFlash();
    if (m) setTimeout(() => setInfo(m), 0);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfo(null);
    if (!username.trim() || !password) {
      setErr(B("Enter your username and password.", "ইউজারনেম ও পাসওয়ার্ড দিন।"));
      return;
    }
    setBusy(true);
    setErr("");
    const [res] = await Promise.all([login(username, password, remember), new Promise((r) => setTimeout(r, 400))]);
    if (res.ok) {
      router.replace("/");
      return;
    }
    setBusy(false);
    setErr(res.error);
    setPassword("");
    pwRef.current?.focus();
  };

  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-[#0f1d33] text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#4f5ef0]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 right-0 h-[30rem] w-[30rem] rounded-full bg-[#2563eb]/20 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IMG.login} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-60 mix-blend-luminosity" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0f1d33]/60 via-[#0f1d33]/70 to-[#0f1d33]/95" />
        <div className="relative flex flex-1 flex-col justify-between p-12 xl:p-16">
          <TechBeezLogo onDark size="lg" />

          <div className="max-w-lg">
            <h1 className="text-[34px] font-semibold leading-[1.15] tracking-tight xl:text-[40px]">
              {B("Run the whole mill from one screen.", "পুরো মিল এক স্ক্রিনে চালান।")}
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[#a3b1cc]">
              {B(
                "Paddy intake, milling yield, godown stock, sales, cheques and your CC loan, live and in taka, for every role in the mill.",
                "ধান ক্রয়, উৎপাদন হার, গুদামের মজুদ, বিক্রয়, চেক ও সিসি ঋণ, সব টাকার হিসাবে, মিলের প্রত্যেক ভূমিকার জন্য।",
              )}
            </p>
          </div>

          <div className="flex items-end justify-between gap-4 text-[12.5px] text-[#8193b3]">
            <p>
              © {DEMO_TODAY.slice(0, 4)} <span className="font-semibold text-[#c5d0e4]">TechBeez Technology, USA</span>. All rights reserved.
            </p>
            <Link prefetch={false} href="/credits/" className="shrink-0 text-[11px] text-[#8193b3] hover:text-white hover:underline">
              {photoCredit(IMG.login)}
            </Link>
          </div>
        </div>
      </aside>

      {/* Sign-in panel */}
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <TechBeezLogo />
          </div>
          <div className="ml-auto flex items-center gap-1 rounded-lg border border-line bg-card p-0.5 text-[12.5px] font-medium shadow-xs">
            {(["en", "bn"] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-md px-2.5 py-1 transition ${lang === l ? "bg-brand text-brand-ink" : "text-ink-2 hover:bg-card-3"}`}>
                {l === "en" ? "English" : "বাংলা"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px]">
            <div className="mb-8">
              <h2 className="text-[26px] font-semibold tracking-tight text-ink">{B("Sign in to TB-ERP", "টিবি-ইআরপি-তে সাইন ইন")}</h2>
              <p className="mt-1.5 text-[14px] text-muted">{lang === "bn" ? BRAND.companyBn : BRAND.company}</p>
            </div>

            {info && <div className="mb-4 rounded-lg border border-brand/20 bg-brand-soft px-3 py-2.5 text-[13px] text-ink">{info}</div>}

            <form onSubmit={submit} className="space-y-4" noValidate>
              <Field label={B("Username", "ইউজারনেম")}>
                <Input
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setErr("");
                  }}
                  placeholder="e.g. nurul.absar"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                />
              </Field>
              <Field label={B("Password", "পাসওয়ার্ড")}>
                <div className="relative">
                  <Input
                    ref={pwRef}
                    type={show ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErr("");
                    }}
                    autoComplete="current-password"
                    className="pr-16"
                  />
                  <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[12px] font-medium text-muted hover:bg-card-3 hover:text-ink">
                    {show ? B("Hide", "লুকান") : B("Show", "দেখান")}
                  </button>
                </div>
              </Field>
              <div className="flex items-center justify-between text-[13px]">
                <label className="flex items-center gap-2 text-ink-2">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
                  {B("Keep me signed in for 7 days", "৭ দিন সাইন ইন রাখুন")}
                </label>
                <button type="button" onClick={() => setInfo(B("Forgot your password? Ask the mill owner or administrator to reset it from Admin → Users.", "পাসওয়ার্ড ভুলে গেলে মালিক বা অ্যাডমিনকে Admin → Users থেকে রিসেট করতে বলুন।"))} className="font-medium text-brand hover:underline">
                  {B("Forgot password?", "পাসওয়ার্ড ভুলে গেছেন?")}
                </button>
              </div>
              {err && (
                <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
                  {err}
                </div>
              )}
              <Button type="submit" className="h-10 w-full text-[14px]" disabled={busy}>
                {busy ? B("Signing in…", "সাইন ইন হচ্ছে…") : B("Sign in", "সাইন ইন")}
              </Button>
            </form>

            <div className="mt-6 rounded-lg border border-line bg-card-2 text-[12.5px] text-muted">
              <button type="button" onClick={() => setDemoOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-left">
                <span>
                  <span className="font-medium text-ink-2">{B("Demo accounts", "ডেমো অ্যাকাউন্ট")}</span> · {B("one per role", "প্রতি ভূমিকায় একটি")}
                </span>
                <span className="text-brand">{demoOpen ? B("Hide", "লুকান") : B("Show", "দেখান")}</span>
              </button>
              {demoOpen && (
                <ul className="divide-y divide-line border-t border-line">
                  {users.map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setUsername(u.username);
                          setPassword(DEMO_PASSWORD);
                          setErr("");
                        }}
                        className="flex w-full items-center justify-between px-4 py-2 text-left transition hover:bg-card-3"
                      >
                        <span className="text-ink-2">{ROLES.find((r) => r.id === u.role)?.label}</span>
                        <span className="font-mono text-[12px] text-muted">{u.username}</span>
                      </button>
                    </li>
                  ))}
                  <li className="px-4 py-2 text-[11.5px]">{B("Click an account to fill the form, then Sign in.", "অ্যাকাউন্টে ক্লিক করে সাইন ইন চাপুন।")}</li>
                </ul>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-[12.5px] text-muted lg:hidden">
          © {DEMO_TODAY.slice(0, 4)} <span className="font-semibold text-ink">TechBeez Technology, USA</span>. All rights reserved.
        </p>
      </main>
    </div>
  );
}
