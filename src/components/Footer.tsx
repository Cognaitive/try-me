import Link from "next/link";
import { AtSign, Globe, Mail, Send } from "lucide-react";
import { Wordmark } from "@/components/ui";
import { productTools, serviceTools } from "@/data/tools";
import { siteConfig } from "@/lib/site-config";

const EMAIL = siteConfig.email;

export function Footer() {
  return (
    <footer className="mt-32 border-t border-white/10">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-1">
          <Link href="/">
            <Wordmark />
          </Link>
          <p className="mt-3 max-w-xs text-sm text-white/50">
            An AI consultancy building software and services that turn data into decisions.
          </p>
        </div>

        <FooterCol title="Products" items={productTools.map((t) => ({ label: t.name, href: `/products/${t.slug}` }))} />
        <FooterCol title="Services" items={serviceTools.map((t) => ({ label: t.name, href: `/services/${t.slug}` }))} />

        <div>
          <h4 className="text-sm font-medium text-white/80">Get in touch</h4>
          <ul className="mt-4 space-y-2">
            <li>
              <Link href="/about" className="text-sm text-white/60 hover:text-white">
                About
              </Link>
            </li>
            <li>
              <Link href="/about/founder" className="text-sm text-white/60 hover:text-white">
                Founder
              </Link>
            </li>
            <li>
              <Link href="/jobs" className="text-sm text-white/60 hover:text-white">
                Jobs
              </Link>
            </li>
            <li>
              <Link href="/contact" className="text-sm text-white/60 hover:text-white">
                Contact
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="text-sm text-white/60 hover:text-white">
                Privacy
              </Link>
            </li>
          </ul>
          <a href={`mailto:${EMAIL}`} className="mt-4 flex items-center gap-2 break-all text-sm text-white/60 hover:text-white">
            <Mail size={15} /> {EMAIL}
          </a>
          <div className="mt-4 flex gap-3 text-white/50">
            <a href="#" aria-label="Website" className="hover:text-white"><Globe size={18} /></a>
            <a href="#" aria-label="Social" className="hover:text-white"><AtSign size={18} /></a>
            <a href="#" aria-label="Message" className="hover:text-white"><Send size={18} /></a>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 py-6 text-center text-xs text-white/40">
        &copy; {new Date().getFullYear()} cogn·ai·tive. Crafted for what&apos;s next.
      </div>
    </footer>
  );
}

function FooterCol({ title, items }: { title: string; items: { label: string; href: string }[] }) {
  return (
    <div>
      <h4 className="text-sm font-medium text-white/80">{title}</h4>
      <ul className="mt-4 space-y-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="text-sm text-white/60 hover:text-white">
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
