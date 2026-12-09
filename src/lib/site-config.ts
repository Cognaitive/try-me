export const siteConfig = {
  name: "cogn·ai·tive",
  alternateNames: ["Cognaitive", "CognAItive", "Cogn'AI'tive", "cogn·ai·tive", "cognaitive.in"] as const,
  domain: "www.cognaitive.in",
  url: "https://www.cognaitive.in",
  email: "enquiry@cognaitive.in",
  /** DPDP grievance officer / complaints contact. */
  grievanceEmail: "complain@cognaitive.in",
  phone: "+919899373399",
  // Replace with your real scheduling link.
  bookingUrl: "https://calendly.com/",
  tagline: "AI software & service, engineered",
  description:
    "Cogn'AI'tive at cognaitive.in builds software-as-a-service and service-as-a-service products that turn data into decisions.",
  keywords: [
    "Cognaitive",
    "CognAItive",
    "Cogn'AI'tive",
    "cognaitive.in",
    "AI consultancy",
    "SaaS",
    "AI products",
    "Cognivision",
    "Cogneducate",
    "LogiFlow",
    "Cognafacture",
    "Try Me",
    "campus SaaS",
    "analytics",
    "AI software India",
  ],
  nav: [
    { href: "/products", label: "Products" },
    { href: "/services", label: "Services" },
    { href: "/about", label: "About" },
    { href: "/jobs", label: "Jobs" },
    { href: "/contact", label: "Contact" },
  ],
  socials: [
    { label: "Website", href: "https://www.cognaitive.in" },
    { label: "Email", href: "mailto:enquiry@cognaitive.in" },
  ],
} as const;

export type SiteConfig = typeof siteConfig;
