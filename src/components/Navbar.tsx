"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { NeonButton, Wordmark } from "@/components/ui";
import { siteConfig } from "@/lib/site-config";

const links = siteConfig.nav;

export function Navbar() {
  const [open, setOpen] = useState(false);
  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <nav className="mx-auto mt-4 flex max-w-6xl items-center justify-between gap-4 rounded-full glass px-5 py-3 sm:px-6">
        <Link href="/" onClick={() => setOpen(false)}>
          <Wordmark />
        </Link>

        <div className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm text-white/70 transition-colors hover:text-white">
              {l.label}
            </Link>
          ))}
        </div>

        <div className="hidden md:block">
          <NeonButton href="/contact" className="px-5 py-2">
            Book a call
          </NeonButton>
        </div>

        <button className="md:hidden text-white/80" onClick={() => setOpen((v) => !v)} aria-label="Menu">
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {open && (
        <div className="mx-auto mt-2 flex max-w-6xl flex-col gap-1 rounded-2xl glass p-3 md:hidden">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="rounded-xl px-4 py-3 text-sm text-white/80 hover:bg-white/5"
            >
              {l.label}
            </Link>
          ))}
          <NeonButton href="/contact" className="mt-1" >
            Book a call
          </NeonButton>
        </div>
      )}
    </header>
  );
}
