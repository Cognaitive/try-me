import { process } from "@/data/home";
import { Reveal, RevealGroup, RevealItem } from "@/components/Reveal";
import { GlassCard, GradientText, Section, SectionHeading } from "@/components/ui";
import { fadeUp } from "@/lib/motion";

export function Process() {
  return (
    <Section id="process" className="py-20">
      <Reveal>
        <SectionHeading
          center
          eyebrow="How we engage"
          title={<>From idea to <GradientText>working system</GradientText></>}
          subtitle="A tight loop that turns ambition into shipped, operating software."
        />
      </Reveal>

      <RevealGroup className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {process.map((s) => (
          <RevealItem key={s.step} variants={fadeUp}>
            <GlassCard className="h-full p-6">
              <div className="font-display text-4xl font-bold text-white/10">{s.step}</div>
              <h3 className="mt-2 font-display text-lg font-semibold">
                <GradientText>{s.title}</GradientText>
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/60">{s.description}</p>
            </GlassCard>
          </RevealItem>
        ))}
      </RevealGroup>
    </Section>
  );
}
