"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { tools } from "@/data/tools";
import { ToolCard } from "@/components/ToolCard";
import { Reveal } from "@/components/Reveal";
import { GradientText, Section, SectionHeading } from "@/components/ui";
import { fadeUp } from "@/lib/motion";
import { cn } from "@/lib/cn";

const filters = [
  { id: "all", label: "Everything" },
  { id: "product", label: "Software (SaaS)" },
  { id: "service", label: "Service as a Service" },
  { id: "live", label: "Live now" },
] as const;

type FilterId = (typeof filters)[number]["id"];

export function ProductGalaxy() {
  const [active, setActive] = useState<FilterId>("all");

  const visible = useMemo(() => {
    if (active === "all") return tools;
    if (active === "live") return tools.filter((t) => t.status === "live");
    return tools.filter((t) => t.category === active);
  }, [active]);

  return (
    <Section id="galaxy" className="py-20">
      <Reveal>
        <SectionHeading
          eyebrow="What we've built"
          title={<>A growing arsenal of <GradientText>intelligent tools</GradientText></>}
          subtitle="A snapshot of what's live today. Each one is a foundation we keep extending, with much more on the way."
        />
      </Reveal>

      <div className="mt-8 flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setActive(f.id)}
            className={cn(
              "relative rounded-full border px-4 py-2 text-sm transition-colors",
              active === f.id
                ? "border-transparent text-ink"
                : "border-white/12 text-white/60 hover:border-white/30 hover:text-white",
            )}
          >
            {active === f.id && (
              <motion.span
                layoutId="galaxy-filter"
                className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-cyan to-violet"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            {f.label}
          </button>
        ))}
      </div>

      <motion.div layout className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {visible.map((tool) => (
            <motion.div
              key={tool.slug}
              layout
              variants={fadeUp}
              initial="hidden"
              animate="show"
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            >
              <ToolCard tool={tool} />
            </motion.div>
          ))}

          <motion.div
            key="coming-soon"
            layout
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="glass flex h-full min-h-[15rem] flex-col items-center justify-center rounded-2xl border-dashed p-6 text-center"
          >
            <Sparkles className="text-violet" />
            <p className="mt-3 font-display text-lg font-semibold">
              <GradientText>Much more to come</GradientText>
            </p>
            <p className="mt-1 text-sm text-white/50">New products and services are in the lab.</p>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </Section>
  );
}
