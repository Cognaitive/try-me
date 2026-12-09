import { Sparkles } from "lucide-react";
import type { Tool } from "@/data/tools";
import { ToolCard } from "@/components/ToolCard";
import { Reveal, RevealGroup, RevealItem } from "@/components/Reveal";
import { GradientText, SectionHeading } from "@/components/ui";
import { fadeUp } from "@/lib/motion";

export function CategoryOverview({
  eyebrow,
  title,
  subtitle,
  items,
}: {
  eyebrow: string;
  title: React.ReactNode;
  subtitle: string;
  items: Tool[];
}) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
      <Reveal>
        <SectionHeading eyebrow={eyebrow} title={title} subtitle={subtitle} />
      </Reveal>
      <RevealGroup className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((tool) => (
          <RevealItem key={tool.slug} variants={fadeUp}>
            <ToolCard tool={tool} />
          </RevealItem>
        ))}
        <RevealItem variants={fadeUp}>
          <div className="glass flex h-full min-h-[15rem] flex-col items-center justify-center rounded-2xl border-dashed p-6 text-center">
            <Sparkles className="text-violet" />
            <p className="mt-3 font-display text-lg font-semibold">
              <GradientText>More on the way</GradientText>
            </p>
            <p className="mt-1 text-sm text-white/50">We&apos;re actively expanding this lineup.</p>
          </div>
        </RevealItem>
      </RevealGroup>
    </section>
  );
}
