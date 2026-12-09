import type { Metadata } from "next";
import { Calendar, Mail, MessageCircle, Phone } from "lucide-react";
import { ContactForm } from "@/components/ContactForm";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText, NeonButton, SectionHeading } from "@/components/ui";
import { siteConfig } from "@/lib/site-config";

const EMAIL = siteConfig.email;
const PHONE = siteConfig.phone;
const WHATSAPP_URL = `https://wa.me/${PHONE.replace(/^\+/, "")}`;

import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Contact",
  description:
    "Email, phone, or book a call to discuss your AI project with Cogn'AI'tive at cognaitive.in.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-16 sm:px-6">
      <Reveal>
        <SectionHeading
          eyebrow="Let's talk"
          title={<>Tell us what you want to <GradientText>build</GradientText></>}
          subtitle="Share a few details and we'll get back to you, or book a call and skip the inbox."
        />
      </Reveal>

      <div className="mt-12 grid gap-6 md:grid-cols-5">
        <Reveal className="md:col-span-3">
          <GlassCard className="p-6 sm:p-8">
            <ContactForm />
          </GlassCard>
        </Reveal>

        <Reveal delay={0.1} className="md:col-span-2">
          <GlassCard className="flex h-full flex-col gap-6 p-6 sm:p-8">
            <div>
              <h3 className="font-display text-lg font-semibold">Prefer a conversation?</h3>
              <p className="mt-2 text-sm text-white/60">Grab a slot and we&apos;ll walk through your idea live.</p>
              <NeonButton href={siteConfig.bookingUrl} external className="mt-4">
                <Calendar size={15} /> Book a call
              </NeonButton>
            </div>
            <div className="border-t border-white/10 pt-6">
              <h3 className="font-display text-lg font-semibold">Email us</h3>
              <a href={`mailto:${EMAIL}`} className="mt-2 flex items-center gap-2 text-sm text-cyan hover:underline">
                <Mail size={15} /> {EMAIL}
              </a>
            </div>
            <div className="border-t border-white/10 pt-6">
              <h3 className="font-display text-lg font-semibold">Call us</h3>
              <a href={`tel:${PHONE}`} className="mt-2 flex items-center gap-2 text-sm text-cyan hover:underline">
                <Phone size={15} /> {PHONE}
              </a>
            </div>
            <div className="border-t border-white/10 pt-6">
              <h3 className="font-display text-lg font-semibold">WhatsApp</h3>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat with us on WhatsApp"
                className="mt-2 flex items-center gap-2 text-sm text-cyan hover:underline"
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
            </div>
          </GlassCard>
        </Reveal>
      </div>
    </div>
  );
}
