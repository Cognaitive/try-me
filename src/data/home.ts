export type RoadmapPhase = {
  period: string;
  title: string;
  description: string;
  status: "shipped" | "building" | "next";
};

export const roadmap: RoadmapPhase[] = [
  {
    period: "Shipped",
    title: "Live in production",
    description:
      "Cognivision, Cogneducate, Cognafacture, and LogiFlow are live, with Try Me in active development.",
    status: "shipped",
  },
  {
    period: "Now building",
    title: "Try Me product try-on",
    description:
      "A storefront try-on experience (watches first) so shoppers can see the product on themselves before they buy.",
    status: "building",
  },
  {
    period: "Next",
    title: "Agentic workflows",
    description:
      "Multi-step AI agents that operate your tools and data end-to-end, not just answer questions.",
    status: "next",
  },
  {
    period: "On the horizon",
    title: "A platform of tools",
    description:
      "More SaaS products and bespoke systems, unified under one intelligence layer. So much more to come.",
    status: "next",
  },
];

export type ProcessStep = {
  step: string;
  title: string;
  description: string;
};

export const process: ProcessStep[] = [
  { step: "01", title: "Discover", description: "We dig into your problem, data and goals to find where AI creates real leverage." },
  { step: "02", title: "Design", description: "We shape the experience around the decisions you need: what users see, what signals matter, and how value reaches them." },
  { step: "03", title: "Deploy", description: "We engineer and ship it end-to-end, integrated with your systems." },
  { step: "04", title: "Scale", description: "We run it as an ongoing capability, extending it as your needs grow." },
];
