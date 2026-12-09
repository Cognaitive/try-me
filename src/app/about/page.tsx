import type { Metadata } from "next";
import Image from "next/image";
import { ArrowRight, Compass, Gauge, Layers, Rocket } from "lucide-react";
import { Reveal, RevealGroup, RevealItem } from "@/components/Reveal";
import { GlassCard, GradientText, NeonButton, SectionHeading } from "@/components/ui";
import { founder } from "@/data/founder";
import { fadeUp } from "@/lib/motion";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Who we are",
  description:
    "Our team, principles, and approach to building SaaS products and bespoke service platforms that turn data into decisions.",
  path: "/about",
});

const principles = [
  { icon: Compass, title: "Depth over surface", body: "We build tools with real analytical substance, not thin shells that only look intelligent." },
  { icon: Gauge, title: "Value from day one", body: "Every product is designed so you get useful output the moment you open it." },
  { icon: Layers, title: "Foundations, not features", body: "Each tool is an extensible base we keep growing alongside your needs." },
  { icon: Rocket, title: "Built to ship", body: "Ideas become working software fast, engineered end-to-end in-house." },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-16 sm:px-6">
      <Reveal>
        <SectionHeading
          eyebrow="Who we are"
          title={<>We turn AI into <GradientText>working leverage</GradientText></>}
          subtitle="An AI consultancy at cognaitive.in building SaaS products and bespoke service platforms for teams who want intelligence shaped to how they actually operate."
        />
      </Reveal>

      <Reveal className="mt-12">
        <GlassCard className="p-8">
          <p className="leading-relaxed text-white/70">
            The name says it: cognition with AI at its core. We started by building the tools we wished existed: a
            video-research engine, an end-to-end product analytics cockpit, a logistics platform that understands its own
            margins, and a real-time product try-on experience. Each began as a real problem and became a product.
            That&apos;s the pattern we repeat for every partner we work with.
          </p>

          <div className="mt-8 grid gap-8 border-t border-white/10 pt-8 sm:grid-cols-2">
            <div>
              <p className="text-xs uppercase tracking-widest text-white/50">Mission</p>
              <p className="mt-3 leading-relaxed text-white/70">
                To build AI products and bespoke platforms that fit how MSMEs and SMEs actually operate, turning their
                data into decisions they can act on from day one.
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest text-white/50">Aim</p>
              <p className="mt-3 leading-relaxed text-white/70">
                To help Digital India make their own choices: software shaped to each business, so teams decide how AI
                works for them instead of bending their operation to fit someone else&apos;s tool.
              </p>
            </div>
          </div>
        </GlassCard>
      </Reveal>

      <Reveal className="mt-8">
        <GlassCard className="overflow-hidden p-0 sm:grid sm:grid-cols-[140px_1fr] sm:items-stretch">
          <div className="relative aspect-[16/9] sm:aspect-auto sm:min-h-[168px]">
            <Image
              src={founder.photo}
              alt={founder.name}
              fill
              className="object-cover object-top"
              sizes="(max-width: 640px) 100vw, 140px"
            />
          </div>
          <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="text-xs uppercase tracking-widest text-white/50">About the founder</p>
              <h3 className="mt-2 font-display text-xl font-semibold sm:text-2xl">
                Meet <GradientText>{founder.name}</GradientText>
              </h3>
              <p className="mt-2 max-w-xl text-sm text-white/60">
                {founder.role} of Cogn&apos;AI&apos;tive. He left corporate IT to build AI that listens first and fits each business, not the other way around.
              </p>
            </div>
            <NeonButton href="/about/founder" className="w-full shrink-0 sm:w-auto">
              Read founder story
            </NeonButton>
          </div>
        </GlassCard>
      </Reveal>

      <div className="mt-16">
        <Reveal>
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">
            What we <GradientText>believe</GradientText>
          </h2>
        </Reveal>
        <RevealGroup className="mt-8 grid gap-5 sm:grid-cols-2">
          {principles.map((p) => (
            <RevealItem key={p.title} variants={fadeUp}>
              <GlassCard className="h-full p-6">
                <p.icon className="text-cyan" size={22} aria-hidden />
                <h3 className="mt-4 font-display text-lg font-semibold">{p.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{p.body}</p>
              </GlassCard>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>

      <Reveal className="mt-16">
        <GlassCard className="relative overflow-hidden p-8 text-center sm:p-12">
          <div className="absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-violet/25 blur-[80px]" aria-hidden />
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">
            Ready to see what we&apos;ve <GradientText>built</GradientText>?
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-white/60">
            Explore live products or start a conversation about what you want to build next.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <NeonButton href="/products">
              Explore products <ArrowRight size={16} />
            </NeonButton>
            <NeonButton href="/contact" variant="ghost">
              Work with us
            </NeonButton>
          </div>
        </GlassCard>
      </Reveal>
    </div>
  );
}
