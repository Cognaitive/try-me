export type ToolStatus = "live" | "beta" | "coming-soon";
export type ToolCategory = "product" | "service";

export type Tool = {
  slug: string;
  name: string;
  category: ToolCategory;
  tagline: string;
  summary: string;
  description: string;
  features: string[];
  status: ToolStatus;
  url?: string;
  thumbnail: string;
  accent: string; // tailwind gradient stops
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  relatedSlugs: string[];
};

export const tools: Tool[] = [
  {
    slug: "cognivision",
    name: "Cognivision",
    category: "product",
    tagline: "YouTube video analysis, summarization, and comment intelligence.",
    summary:
      "A video research platform for YouTube analysis. Summarize spoken content, analyze comments, and synthesize insights across multiple videos into queryable intelligence.",
    description:
      "Cognivision is a YouTube video research engine that turns one or many videos into structured, evidence-backed intelligence. It pulls metadata (channel, views, likes, publish date), delivers video summarization of spoken content and comment analysis, and adds scene-by-scene breakdowns with timestamps, key moments, and on-screen text for visual as well as audio context. Multi-video runs produce cross-video executive summaries and theme synthesis: multi-video intelligence that surfaces patterns a single watch would miss, with a follow-up Q&A layer that answers only from the analyzed material. Try it live at cognivision.cognaitive.in.",
    features: [
      "YouTube video analysis with metadata, spoken-content and comment summaries",
      "Scene-by-scene breakdowns with timestamps and on-screen text",
      "Cross-video executive summaries and multi-video theme synthesis",
      "Grounded Q&A for video research that cites only analyzed material",
    ],
    status: "live",
    url: "https://cognivision.cognaitive.in",
    thumbnail: "/products/cognivision.svg",
    accent: "from-cyan to-violet",
    seoTitle: "Cognivision | YouTube Video Analysis & Summarization",
    seoDescription:
      "YouTube video research, summarization, and comment analysis. Multi-video intelligence with scene breakdowns and grounded Q&A. Live at cognivision.cognaitive.in.",
    seoKeywords: [
      "YouTube video analysis",
      "video summarization",
      "comment analysis",
      "video research",
      "multi-video intelligence",
      "cognivision.cognaitive.in",
    ],
    relatedSlugs: ["try-me", "cogneducate"],
  },
  {
    slug: "try-me",
    name: "Try Me",
    category: "product",
    tagline: "Virtual try-on and AR watch try-on, in real time.",
    summary:
      "A drop-in virtual try-on experience with real-time AR watch try-on and 3D product placement. Shoppers see products on themselves before they buy.",
    description:
      "Try Me delivers virtual try-on and AR try-on for e-commerce, starting with real-time watch try-on that lets shoppers place products on their own wrist through their camera. True-to-life 3D product try-on visuals help buyers check fit and feel before purchase. The experience is designed to embed on any storefront and expand across categories. Early and actively in development.",
    features: [
      "Real-time AR watch try-on through your camera",
      "True-to-life 3D product try-on visuals for an accurate fit",
      "Virtual try-on designed to embed on any storefront",
      "Expanding to more product categories",
    ],
    status: "coming-soon",
    url: undefined,
    thumbnail: "/products/try-me.svg",
    accent: "from-magenta to-violet",
    seoTitle: "Try Me | Virtual Try-On & AR Watch Try-On",
    seoDescription:
      "Real-time virtual try-on and AR watch try-on for e-commerce. 3D product try-on that embeds on any storefront, so shoppers see products on their body before they buy.",
    seoKeywords: [
      "virtual try-on",
      "AR try-on",
      "watch try-on",
      "3D product try-on",
      "real-time try-on",
    ],
    relatedSlugs: ["cognivision"],
  },
  {
    slug: "cogneducate",
    name: "Cogneducate",
    category: "product",
    tagline: "Campus ops that ships as one desk.",
    summary:
      "A modular campus platform spanning admissions through alumni, with Cogneducate AI grounded in live campus data, not brochure FAQ. Request a demo, chat with Cognaitive Success, and see the product before you buy.",
    description:
      "Cogneducate turns campus operations into working software you can walk through, not a deck of module icons. Campuses enable the feature packs they need; institute admins assign subsets per user. Primary, secondary, and college tenants get different default catalogs (schools skip placements and alumni; colleges run the full spine). Cogneducate AI is grounded in fees, funnel, attendance, and gate events for the signed-in role. Integrations inject tools you already run: messaging, payments, gate webhooks, GPS, accounting bridges, instead of locking you to a single vendor SKU. Co-brand shows Cogneducate beside the institution name; mobile is one Cogneducate app with role shells. Pair with Cognivision when your team needs video research intelligence alongside campus ops.",
    features: [
      "Modular entitlements: enable feature packs per institution; admins assign a subset per user",
      "Primary, secondary, and college packs shaped for school vs full college spine",
      "Campus spine: admissions CRM, SIS, fees, exams, hostel & gate, LMS, placements & alumni, HR, analytics, parent portal, executive cockpit, Program 360",
      "Cogneducate AI: role-scoped Q&A over live campus facts, with offline rule insights when the model host is down",
      "Integrations hub for WhatsApp/SMS, payments, gate/RFID, bus GPS, LMS, accounting, and custom connectors",
      "Enquiry-based demo: request access, get pending allotment, and chat with Cognaitive Success in-product",
      "Institution co-brand: Cogneducate + campus name/logo wherever the association appears",
      "One Cogneducate mobile app; home and nav morph by role",
    ],
    status: "live",
    url: "https://cogneducate.cognaitive.in",
    thumbnail: "/products/cogneducate.svg",
    accent: "from-cyan to-magenta",
    seoTitle: "Cogneducate: Campus ops & AI | Cogn'AI'tive",
    seoDescription:
      "Cogneducate by Cognaitive: modular campus software for schools, colleges, and multi-campus groups. Grounded Campus AI, integrations you already run. Live at cogneducate.cognaitive.in.",
    seoKeywords: [
      "Cogneducate",
      "campus SaaS",
      "school management software",
      "college ERP",
      "campus AI",
      "admissions CRM",
      "student information system",
      "multi-campus",
    ],
    relatedSlugs: ["cognivision", "cognafacture", "logiflow"],
  },
  {
    slug: "cognafacture",
    name: "Cognafacture",
    category: "product",
    tagline: "CRM, ERP, and AI manufacturing analytics, from factory to post-sale.",
    summary:
      "End-to-end factory intelligence connecting CRM and ERP signals with AI manufacturing analytics across development, launch, sales, warranty, support, returns, and teardown in one cockpit.",
    description:
      "Cognafacture unifies CRM, ERP, and operational data into a single AI manufacturing analytics cockpit, from product inception and development through launch and sales into post-sale. Reviews, warranty and repairs, support tickets, returns, and teardown lab findings sit alongside performance signals, sliced by product, brand, category, and time. Beyond simple KPIs: rolling unit and cost PPM, monthly trends, repair and return intensity, support cluster analysis, and forward-looking factory intelligence (predicted sales, warranty claims, returns, support tickets, stock-out risk). A conversational Copilot runs multi-source deep dives and recommends prioritized next steps. Live at manufacturing.cognaitive.in.",
    features: [
      "CRM and ERP signals unified with factory intelligence",
      "End-to-end analytics: reviews, warranty, support, returns, teardown",
      "Rolling unit/cost PPM, trends and predictive manufacturing metrics",
      "Conversational Copilot for multi-source deep dives",
    ],
    status: "live",
    url: "https://manufacturing.cognaitive.in",
    thumbnail: "/products/cognafacture.svg",
    accent: "from-cyan to-magenta",
    seoTitle: "Cognafacture | CRM, ERP & AI Factory Intelligence",
    seoDescription:
      "Cognafacture: AI manufacturing analytics with CRM and ERP integration. End-to-end factory intelligence from development through post-sale. Live at manufacturing.cognaitive.in.",
    seoKeywords: [
      "Cognafacture",
      "CRM",
      "ERP",
      "AI manufacturing analytics",
      "factory intelligence",
      "manufacturing.cognaitive.in",
    ],
    relatedSlugs: ["logiflow", "cognivision"],
  },
  {
    slug: "logiflow",
    name: "LogiFlow",
    category: "service",
    tagline: "Courier aggregator with freight management and shipment tracking.",
    summary:
      "An Indian logistics platform and courier aggregator focused on freight management, shipment tracking, pricing governance, and payment integrity.",
    description:
      "LogiFlow is a courier aggregator and logistics platform that goes well beyond quote-and-book. Operators get sell-side pricing from uploaded rate cards (zones, matrix, charges, ODA) with line-item breakdowns, compared to live carrier cost at booking, plus freight management with per-order margin, GST splits, and recapture actions. Shipment tracking covers weight disputes, NDR, and e-way bills. Wallet operations cover recharge, automatic crediting, daily settlement reconciliation with drift detection, refund routing, and safe retries that never double-charge. Bulk booking and KYC-gated payouts round out the platform. Live at logiflow.cognaitive.in.",
    features: [
      "Courier aggregator with rate-card pricing vs live carrier cost",
      "Freight management: per-order margin, GST splits, margin analytics",
      "Shipment tracking, weight disputes, NDR, e-way bills, bulk booking",
      "Wallet recharge, settlement reconciliation and safe payment retries",
    ],
    status: "live",
    url: "https://logiflow.cognaitive.in",
    thumbnail: "/products/logiflow.svg",
    accent: "from-violet to-cyan",
    seoTitle: "LogiFlow | Courier Aggregator & Freight Management Platform",
    seoDescription:
      "Indian courier aggregator and logistics platform with freight management, shipment tracking, and margin analytics. Live at logiflow.cognaitive.in.",
    seoKeywords: [
      "courier aggregator",
      "logistics platform",
      "freight management",
      "shipment tracking",
      "logiflow.cognaitive.in",
    ],
    relatedSlugs: ["cognafacture"],
  },
  {
    slug: "cognaloom",
    name: "Cognaloom",
    category: "service",
    tagline: "Offline-first AI ERP for saree and apparel manufacturing and trade.",
    summary:
      "A bespoke ERP for an Indian saree and apparel manufacturer-trader running multiple firms: a shop-floor tablet app that works offline and syncs, AI bill reading, job-work, piece-level barcodes, stock ageing and sales analytics.",
    description:
      "Cognaloom is an offline-first AI ERP built for an Indian saree and apparel manufacturer-trader operating several firms. A Flutter tablet app runs on the shop floor, keeps working without internet and syncs when the connection returns. Purchase and job-worker bills are read from photos with on-device OCR plus AI, then checked in a side-by-side view against the original before anything is saved. Job-work challans and payments are tracked per worker. Every piece gets a unique serial barcode (USN) with label printing and price codes, and the stock room is monitored with five-band traffic-light ageing. Design costing, a production tracker and sales analytics sit alongside time-limited catalogue links that can be shared with clients. Tally stays the official books; Cognaloom cross-verifies against it rather than replacing it. The backend runs on Supabase with row-level security, with Cloudflare Workers handling the AI calls.",
    features: [
      "Flutter tablet app for the shop floor that works offline and syncs",
      "Purchase and job-worker bills read from photos with on-device OCR and AI, verified side by side",
      "Job-work challans and payments tracked per worker",
      "Piece-level serial barcodes (USN) with label printing and price codes",
      "Stock-room ageing on a five-band traffic light",
      "Design costing, production tracker and sales analytics",
      "Time-limited catalogue links for clients",
      "Tally remains the official books; Cognaloom cross-verifies against it",
      "Supabase backend with row-level security; Cloudflare Workers for AI",
    ],
    status: "beta",
    url: undefined,
    thumbnail: "/products/cognaloom.svg",
    accent: "from-magenta to-cyan",
    seoTitle: "Cognaloom | Offline-First AI ERP for Saree & Apparel Manufacturing",
    seoDescription:
      "Cognaloom: an offline-first AI ERP for saree and apparel manufacturer-traders. Tablet app, AI bill reading, job-work, piece barcodes, stock ageing, production and sales analytics, with Tally cross-verification.",
    seoKeywords: [
      "Cognaloom",
      "textile ERP",
      "saree manufacturing software",
      "apparel ERP India",
      "offline-first ERP",
      "AI bill reading",
      "job work challan software",
    ],
    relatedSlugs: ["cognafacture", "logiflow"],
  },
];

export const productTools = tools.filter((t) => t.category === "product");
export const serviceTools = tools.filter((t) => t.category === "service");
export const getTool = (slug: string) => tools.find((t) => t.slug === slug);
