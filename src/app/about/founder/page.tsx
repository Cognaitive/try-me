import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Mail, MapPin } from "lucide-react";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText, NeonButton, SectionHeading } from "@/components/ui";
import { founder } from "@/data/founder";
import { createPageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = createPageMetadata({
  title: `About the Founder: ${founder.name}`,
  description: founder.shortBio,
  path: "/about/founder",
  keywords: [founder.name, "founder", "Cognaitive founder", "AI consultancy India"],
});

function InitialsMark() {
  const initials = founder.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      aria-hidden
      className="flex h-full w-full items-center justify-center bg-gradient-to-br from-cyan/30 via-violet/40 to-magenta/30"
    >
      <span className="font-display text-5xl font-semibold tracking-tight text-white sm:text-6xl">{initials}</span>
    </div>
  );
}

export default function FounderPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-16 sm:px-6">
      <Link href="/about" className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white">
        <ArrowLeft size={15} /> Back to About
      </Link>

      <Reveal className="mt-8">
        <SectionHeading
          eyebrow="About the founder"
          title={
            <>
              {founder.name}, <GradientText>{founder.role}</GradientText>
            </>
          }
          subtitle={founder.tagline}
        />
      </Reveal>

      <Reveal className="mt-10">
        <GlassCard className="overflow-hidden p-0 sm:grid sm:grid-cols-[240px_1fr]">
          <div className="relative aspect-[4/5] sm:aspect-auto sm:min-h-[280px]">
            {founder.photo ? (
              <Image
                src={founder.photo}
                alt={founder.name}
                fill
                className="object-cover object-top"
                sizes="(max-width: 640px) 100vw, 240px"
                priority
              />
            ) : (
              <InitialsMark />
            )}
          </div>
          <div className="flex flex-col justify-center gap-4 p-6 sm:p-8">
            <div>
              <p className="font-display text-2xl font-semibold">{founder.name}</p>
              <p className="mt-1 text-sm text-white/55">
                {founder.role}, {founder.company}
              </p>
            </div>
            <p className="text-sm leading-relaxed text-white/70">{founder.shortBio}</p>
            <div className="flex flex-wrap gap-4 text-sm text-white/55">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} className="text-cyan" /> {founder.location}
              </span>
              <a href={`mailto:${founder.email}`} className="inline-flex items-center gap-1.5 hover:text-white">
                <Mail size={14} className="text-cyan" /> {founder.email}
              </a>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <NeonButton href="/contact">Work with us</NeonButton>
              {founder.linkedin ? (
                <NeonButton href={founder.linkedin} external variant="ghost">
                  LinkedIn
                </NeonButton>
              ) : (
                <NeonButton href={`mailto:${founder.email}`} external variant="ghost">
                  Email Parth
                </NeonButton>
              )}
            </div>
          </div>
        </GlassCard>
      </Reveal>

      <div className="mt-14 space-y-5">
        <Reveal>
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">
            The <GradientText>story</GradientText>
          </h2>
        </Reveal>
        {founder.story.map((paragraph) => (
          <Reveal key={paragraph.slice(0, 32)}>
            <p className="text-white/70 leading-relaxed">{paragraph}</p>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-16">
        <GlassCard className="relative overflow-hidden p-8 text-center sm:p-12">
          <div className="absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-violet/25 blur-[80px]" />
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">
            Have an idea that needs <GradientText>intelligence</GradientText>?
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-white/60">
            Reach out to {siteConfig.name}. We&apos;ll tell you how AI can make it faster, smarter, or possible.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <NeonButton href="/contact">Start a conversation</NeonButton>
            <NeonButton href="/products" variant="ghost">
              See what we&apos;ve shipped
            </NeonButton>
          </div>
        </GlassCard>
      </Reveal>
    </div>
  );
}
