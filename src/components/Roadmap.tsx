import { cn } from "@/lib/cn";
import { roadmap } from "@/data/home";
import { Reveal, RevealGroup, RevealItem } from "@/components/Reveal";
import { GradientText, Section, SectionHeading } from "@/components/ui";
import { fadeUp } from "@/lib/motion";

const dot: Record<string, string> = {
  shipped: "bg-emerald-400",
  building: "bg-amber-400",
  next: "bg-white/40",
};

export function Roadmap() {
  return (
    <Section id="roadmap" className="py-20">
      <Reveal>
        <SectionHeading
          eyebrow="Where we're going"
          title={<>This is just the <GradientText>beginning</GradientText></>}
          subtitle="What we've shipped is the foundation. Here's the trajectory."
        />
      </Reveal>

      <RevealGroup className="relative mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <div className="pointer-events-none absolute left-0 right-0 top-[7px] hidden h-px bg-gradient-to-r from-transparent via-white/15 to-transparent lg:block" />
        {roadmap.map((phase) => (
          <RevealItem key={phase.title} variants={fadeUp} className="relative">
            <div className="flex items-center gap-3">
              <span className={cn("h-3.5 w-3.5 rounded-full ring-4 ring-ink", dot[phase.status])} />
              <span className="text-xs uppercase tracking-widest text-white/45">{phase.period}</span>
            </div>
            <h3 className="mt-4 font-display text-lg font-semibold">{phase.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-white/60">{phase.description}</p>
          </RevealItem>
        ))}
      </RevealGroup>
    </Section>
  );
}
