import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Briefcase, MapPin } from "lucide-react";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText, NeonButton, SectionHeading } from "@/components/ui";
import { listJobs } from "@/lib/jobs";
import { createPageMetadata } from "@/lib/seo";

export const revalidate = 60;

export const metadata: Metadata = createPageMetadata({
  title: "Jobs",
  description: "Open roles at Cogn'AI'tive: build production-grade AI products with a small engineering team in New Delhi.",
  path: "/jobs",
  keywords: ["Cognaitive jobs", "AI jobs New Delhi", "data engineering internship"],
});

export default async function JobsPage() {
  const jobs = await listJobs();
  return (
    <div className="mx-auto max-w-5xl px-5 py-16 sm:px-6">
      <Reveal>
        <SectionHeading
          eyebrow="Careers"
          title={<>Build AI that <GradientText>ships</GradientText></>}
          subtitle="We engineer production systems end to end. If you like real data, careful work and shipping, we'd like to hear from you."
        />
      </Reveal>

      <div className="mt-12 grid gap-5">
        {jobs.length === 0 && (
          <GlassCard className="p-8 text-center">
            <p className="text-white/70">There are no open roles right now.</p>
            <NeonButton href="/contact" variant="ghost" className="mt-5">
              Get in touch anyway
            </NeonButton>
          </GlassCard>
        )}
        {jobs.map((job, i) => (
          <Reveal key={job.slug} delay={i * 0.05}>
            <Link
              href={`/jobs/${job.slug}`}
              className="glass neon-border group flex flex-col gap-4 rounded-2xl p-6 transition-shadow hover:glow sm:flex-row sm:items-center sm:justify-between sm:p-8"
            >
              <div>
                <h2 className="font-display text-2xl font-semibold">{job.title}</h2>
                <div className="mt-2 flex flex-wrap gap-4 text-sm text-white/55">
                  {job.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={14} /> {job.location}
                    </span>
                  )}
                  {job.employmentType && (
                    <span className="inline-flex items-center gap-1.5">
                      <Briefcase size={14} /> {job.employmentType}
                    </span>
                  )}
                </div>
                {job.summary && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/65">{job.summary}</p>}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm text-white/70 group-hover:text-white">
                View &amp; apply <ArrowUpRight size={16} />
              </span>
            </Link>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
