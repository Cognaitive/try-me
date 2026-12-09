import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Boxes, Cpu, Layers } from "lucide-react";
import { createPageMetadata } from "@/lib/seo";
import { Hero } from "@/components/Hero";
import { Marquee } from "@/components/Marquee";
import { Counter } from "@/components/Counter";
import { ProductGalaxy } from "@/components/ProductGalaxy";
import { TryMe3D } from "@/components/TryMe3D";
import { Roadmap } from "@/components/Roadmap";
import { Process } from "@/components/Process";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText, NeonButton, Section, SectionHeading } from "@/components/ui";

export const metadata: Metadata = createPageMetadata({
  title: "cogn·ai·tive | AI software & services | cognaitive.in",
  description:
    "Cogn'AI'tive at cognaitive.in builds AI software-as-a-service and service-as-a-service products (Cognivision, Cogneducate, Try Me, Cognafacture, and LogiFlow) that turn data into decisions.",
  path: "",
});

const stats = [
  { to: 4, suffix: "+", label: "Tools shipped" },
  { to: 2, label: "Delivery models" },
  { to: 100, suffix: "%", label: "Built in-house" },
  { to: 12, suffix: "+", label: "AI capabilities" },
];

export default function Home() {
  return (
    <>
      <Hero />
      <Marquee />

      {/* Two pillars */}
      <Section className="py-24">
        <Reveal>
          <SectionHeading
            center
            eyebrow="How we work"
            title={<>Two ways to put <GradientText>AI to work</GradientText></>}
            subtitle="Whether you want a product you can log into tomorrow or a bespoke system built around your operation, we cover both ends."
          />
        </Reveal>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <Reveal>
            <GlassCard className="h-full p-8">
              <Boxes className="text-cyan" />
              <h3 className="mt-4 font-display text-2xl font-semibold">Software as a Service</h3>
              <p className="mt-3 text-white/60">
                Ready-to-use AI products with clean interfaces and real depth. Sign in and get value from day one,
                from video intelligence and factory analytics to real-time product try-on.
              </p>
              <Link href="/products" className="mt-6 inline-flex items-center gap-1 text-sm text-cyan transition-all hover:gap-2">
                See products <ArrowRight size={15} />
              </Link>
            </GlassCard>
          </Reveal>
          <Reveal delay={0.1}>
            <GlassCard className="h-full p-8">
              <Layers className="text-magenta" />
              <h3 className="mt-4 font-display text-2xl font-semibold">Service as a Service</h3>
              <p className="mt-3 text-white/60">
                Bespoke platforms engineered around your business: logistics systems and copilots, owned and
                operated as an ongoing capability.
              </p>
              <Link href="/services" className="mt-6 inline-flex items-center gap-1 text-sm text-magenta transition-all hover:gap-2">
                See services <ArrowRight size={15} />
              </Link>
            </GlassCard>
          </Reveal>
        </div>
      </Section>

      {/* Product galaxy */}
      <ProductGalaxy />

      {/* Interactive 3D Try Me teaser */}
      <TryMe3D />

      {/* Roadmap */}
      <Roadmap />

      {/* Process */}
      <Process />

      {/* Stats */}
      <Section className="py-24">
        <Reveal>
          <GlassCard className="grid grid-cols-2 gap-8 p-10 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="text-center">
                <div className="font-display text-4xl font-bold sm:text-5xl">
                  <GradientText>
                    <Counter to={s.to} suffix={s.suffix} />
                  </GradientText>
                </div>
                <p className="mt-2 text-sm text-white/50">{s.label}</p>
              </div>
            ))}
          </GlassCard>
        </Reveal>
      </Section>

      {/* CTA band */}
      <Section>
        <Reveal>
          <GlassCard className="relative overflow-hidden p-10 text-center sm:p-16">
            <div className="absolute -top-20 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-violet/30 blur-[90px]" />
            <Cpu className="mx-auto text-cyan" />
            <h2 className="mt-5 font-display text-3xl font-semibold sm:text-4xl">
              Have an idea that needs <GradientText>intelligence</GradientText>?
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-white/60">
              Tell us what you&apos;re trying to build. We&apos;ll tell you how AI makes it faster, smarter, or possible.
            </p>
            <div className="mt-8 flex justify-center">
              <NeonButton href="/contact">
                Start a conversation <ArrowRight size={16} />
              </NeonButton>
            </div>
          </GlassCard>
        </Reveal>
      </Section>
    </>
  );
}
