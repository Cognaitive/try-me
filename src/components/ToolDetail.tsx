import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowUpRight, Check, ExternalLink } from "lucide-react";
import type { Tool } from "@/data/tools";
import { getTool } from "@/data/tools";
import { StatusPill } from "@/components/ToolCard";
import { Reveal } from "@/components/Reveal";
import { TryMePreview } from "@/components/tryme/TryMePreview";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";

export function ToolDetail({ tool }: { tool: Tool }) {
  const backHref = tool.category === "product" ? "/products" : "/services";
  const backLabel = tool.category === "product" ? "All products" : "All services";
  const relatedTools = tool.relatedSlugs.map((slug) => getTool(slug)).filter((t): t is Tool => t !== undefined);

  return (
    <article className="mx-auto max-w-4xl px-5 py-16 sm:px-6">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white">
        <ArrowLeft size={15} /> {backLabel}
      </Link>

      <Reveal className="mt-8">
        <div className="relative mb-8 aspect-[16/9] overflow-hidden rounded-2xl border border-white/10">
          <Image
            src={tool.thumbnail}
            alt=""
            fill
            className="object-cover"
            sizes="(max-width: 896px) 100vw, 896px"
            priority
          />
          <div className="absolute left-4 top-4">
            <StatusPill status={tool.status} />
          </div>
        </div>
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{tool.name}</h1>
        <p className="mt-3 text-lg text-white/60">{tool.tagline}</p>
      </Reveal>

      <Reveal className="mt-8">
        <p className="text-white/70 leading-relaxed">{tool.description}</p>
      </Reveal>

      {tool.slug === "try-me" && (
        <Reveal className="mt-10">
          <TryMePreview withGenerator />
        </Reveal>
      )}

      <Reveal className="mt-10">
        <h2 className="font-display text-xl font-semibold">
          What it <GradientText>does</GradientText>
        </h2>
        <GlassCard className="mt-4 p-6">
          <ul className="grid gap-4 sm:grid-cols-2">
            {tool.features.map((f) => (
              <li key={f} className="flex gap-3 text-sm text-white/70">
                <Check size={18} className="mt-0.5 shrink-0 text-cyan" />
                {f}
              </li>
            ))}
          </ul>
        </GlassCard>
      </Reveal>

      <Reveal className="mt-10 flex flex-wrap gap-3">
        {tool.url ? (
          <NeonButton href={tool.url} external>
            Visit live tool <ExternalLink size={15} />
          </NeonButton>
        ) : (
          <NeonButton href="/contact">Request a demo</NeonButton>
        )}
        <NeonButton href="/contact" variant="ghost">
          Talk to us about this
        </NeonButton>
      </Reveal>

      {relatedTools.length > 0 && (
        <Reveal className="mt-12">
          <h2 className="font-display text-xl font-semibold">
            Related <GradientText>offerings</GradientText>
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {relatedTools.map((related) => {
              const href =
                related.category === "product" ? `/products/${related.slug}` : `/services/${related.slug}`;
              return (
                <li key={related.slug}>
                  <Link
                    href={href}
                    className="glass group flex items-center justify-between rounded-xl p-4 transition-shadow hover:glow"
                  >
                    <div>
                      <p className="font-display font-semibold">{related.name}</p>
                      <p className="mt-0.5 text-sm text-white/50">{related.tagline}</p>
                    </div>
                    <ArrowUpRight
                      size={18}
                      className="shrink-0 text-white/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Reveal>
      )}
    </article>
  );
}
