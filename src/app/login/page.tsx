"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo, TechBeezLogo } from "@/components/logo";
import { Button, Field, Input, Select } from "@/components/ui";
import { BRAND, DEMO_TODAY } from "@/lib/config";
import { ROLES } from "@/lib/nav";
import { useUi } from "@/lib/store";
import type { Role } from "@/lib/types";

function username(person: string) {
  const parts = person.replace(/^(Alhaj|Engr\.|Md\.)\s+/, "").replace(/,.*$/, "").split(" ").filter(Boolean);
  return parts.slice(0, 2).join(".").toLowerCase();
}

export default function LoginPage() {
  const router = useRouter();
  const { signIn, lang, setLang } = useUi();
  const [role, setRole] = useState<Role>("owner");
  const [user, setUser] = useState(username(ROLES[0].person));
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const B = (en: string, bn: string) => (lang === "bn" ? bn : en);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.trim() || !password) {
      setErr(B("Enter your username and password.", "ইউজারনেম ও পাসওয়ার্ড দিন।"));
      return;
    }
    setBusy(true);
    setTimeout(() => {
      signIn(role);
      router.replace("/");
    }, 450);
  };

  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-[#0f1d33] text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#4f5ef0]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 right-0 h-[30rem] w-[30rem] rounded-full bg-[#2563eb]/20 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "44px 44px" }}
        />
        <div className="relative flex flex-1 flex-col justify-between p-12 xl:p-16">
          <TechBeezLogo onDark size="lg" />

          <div className="max-w-lg">
            <div className="mb-5 inline-flex rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
              <Logo onDark sub="Rice Mill ERP" />
            </div>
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

          <p className="text-[12.5px] text-[#8193b3]">
            © {DEMO_TODAY.slice(0, 4)} <span className="font-semibold text-[#c5d0e4]">TechBeez Technology, USA</span>. All rights reserved.
          </p>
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
              <button key={l} onClick={() => setLang(l)} className={`rounded-md px-2.5 py-1 transition ${lang === l ? "bg-brand text-brand-ink" : "text-ink-2 hover:bg-card-3"}`}>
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

            <form onSubmit={submit} className="space-y-4">
              <Field label={B("Sign in as", "ভূমিকা")}>
                <Select
                  value={role}
                  onChange={(e) => {
                    const r = e.target.value as Role;
                    setRole(r);
                    setUser(username(ROLES.find((x) => x.id === r)!.person));
                  }}
                  options={ROLES.map((r) => ({ value: r.id, label: `${r.label} · ${r.person}` }))}
                />
              </Field>
              <Field label={B("Username", "ইউজারনেম")}>
                <Input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" />
              </Field>
              <Field label={B("Password", "পাসওয়ার্ড")}>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErr("");
                  }}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </Field>
              <div className="flex items-center justify-between text-[13px]">
                <label className="flex items-center gap-2 text-ink-2">
                  <input type="checkbox" defaultChecked className="h-4 w-4 accent-[var(--brand)]" />
                  {B("Keep me signed in", "সাইন ইন রাখুন")}
                </label>
                <span className="font-medium text-brand">{B("Forgot password?", "পাসওয়ার্ড ভুলে গেছেন?")}</span>
              </div>
              {err && <div className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</div>}
              <Button type="submit" className="h-10 w-full text-[14px]" disabled={busy}>
                {busy ? B("Signing in…", "সাইন ইন হচ্ছে…") : B("Sign in", "সাইন ইন")}
              </Button>
            </form>

            <div className="mt-6 rounded-lg border border-line bg-card-2 px-4 py-3 text-[12.5px] leading-relaxed text-muted">
              <span className="font-medium text-ink-2">{B("Demo environment.", "ডেমো পরিবেশ।")}</span>{" "}
              {B("Choose any role and enter any password. Each role sees only its own menus.", "যেকোনো ভূমিকা বেছে নিন, যেকোনো পাসওয়ার্ড দিন। প্রত্যেক ভূমিকা শুধু নিজের মেনু দেখে।")}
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
