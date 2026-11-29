"use client";

import Link from "next/link";
import { TechBeezLogo } from "@/components/logo";
import { IMAGE_CREDITS } from "@/lib/images";

export default function CreditsPage() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <TechBeezLogo />
          <Link prefetch={false} href="/" className="text-[13px] font-medium text-brand hover:underline">
            Back to TB-ERP
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Image credits</h1>
        <p className="mt-1.5 max-w-3xl text-[13.5px] text-muted">
          Photographs are from Wikimedia Commons and used under their Creative Commons licences. Images marked CC BY-SA were cropped and resized for this product; those
          adaptations are shared under the same licence.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {IMAGE_CREDITS.map((c) => (
            <li key={c.file} className="overflow-hidden rounded-xl border border-line bg-card shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.file} alt={c.alt} className="h-36 w-full object-cover" loading="lazy" />
              <div className="space-y-1 p-4 text-[13px]">
                <div className="font-medium text-ink">{c.alt}</div>
                <div className="text-muted">Used on: {c.usedOn}</div>
                <div className="text-ink-2">
                  Photo by {c.artist} ·{" "}
                  <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">
                    {c.license}
                  </a>
                </div>
                <div className="text-muted">
                  <a href={c.source} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {c.title}
                  </a>{" "}
                  · {c.changes}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <footer className="border-t border-line bg-card">
        <div className="mx-auto max-w-5xl px-5 py-4 text-[13px] text-muted">
          © 2026 <span className="font-semibold text-ink">TechBeez Technology, USA</span>. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
