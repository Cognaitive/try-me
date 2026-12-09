import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Briefcase, Check, MapPin } from "lucide-react";
import { ApplyForm } from "@/components/ApplyForm";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText } from "@/components/ui";
import { getJob, parseJobBody } from "@/lib/jobs";
import { createPageMetadata } from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJob(slug);
  if (!job) return {};
  return createPageMetadata({
    title: `${job.title} · ${job.location}`,
    description: job.summary || `${job.title} at Cogn'AI'tive.`,
    path: `/jobs/${job.slug}`,
  });
}

export default async function JobPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const job = await getJob(slug);
  if (!job) notFound();
  const blocks = parseJobBody(job.body);

  return (
    <article className="mx-auto max-w-4xl px-5 py-16 sm:px-6">
      <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white">
        <ArrowLeft size={15} /> All jobs
      </Link>

      <Reveal className="mt-8">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{job.title}</h1>
        <div className="mt-4 flex flex-wrap gap-4 text-sm text-white/60">
          {job.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={15} /> {job.location}
            </span>
          )}
          {job.employmentType && (
            <span className="inline-flex items-center gap-1.5">
              <Briefcase size={15} /> {job.employmentType}
            </span>
          )}
        </div>
      </Reveal>

      <Reveal className="mt-10 space-y-4">
        {blocks.map((b, i) =>
          b.kind === "h2" ? (
            <h2 key={i} className="pt-4 font-display text-xl font-semibold">
              {b.text}
            </h2>
          ) : b.kind === "ul" ? (
            <ul key={i} className="space-y-2.5">
              {b.items.map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-relaxed text-white/70">
                  <Check size={16} className="mt-0.5 shrink-0 text-cyan" />
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p key={i} className="leading-relaxed text-white/70">
              {b.text}
            </p>
          ),
        )}
      </Reveal>

      <Reveal className="mt-12" >
        <h2 id="apply" className="font-display text-2xl font-semibold">
          Apply for this <GradientText>role</GradientText>
        </h2>
        <GlassCard className="mt-5 p-6 sm:p-8">
          <ApplyForm jobSlug={job.slug} screeningUrl={job.screeningUrl} />
        </GlassCard>
      </Reveal>
    </article>
  );
}
