export type WatchDemoPack = {
  id: string;
  label: string;
  hint: string;
  slots: Record<"front" | "back" | "side" | "strip", string>;
};

/** Tissot retail WebPs (black studio). ZOOM is the clasp strip, not the dial. */
export const TISSOT_T156_BALLADE_DEMO: WatchDemoPack = {
  id: "t156-ballade",
  label: "Tissot Ballade T156.410.11.351.00",
  hint:
    "Use shadow for Front (full dial), PROFIL for Side, B1 for Back, and ZOOM for Strip (clasp on the band). Do not put ZOOM in Front.",
  slots: {
    front: "/tryme/demos/t156-ballade/front.webp",
    back: "/tryme/demos/t156-ballade/back.webp",
    side: "/tryme/demos/t156-ballade/side.webp",
    strip: "/tryme/demos/t156-ballade/strip.webp",
  },
};

export const WATCH_DEMOS = [TISSOT_T156_BALLADE_DEMO] as const;