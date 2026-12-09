import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { siteConfig } from "@/lib/site-config";

export const alt = "cogn·ai·tive | AI software & services for what's next";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const logoData = await readFile(join(process.cwd(), "public/brand/logo-dark.png"));
  const logoSrc = `data:image/png;base64,${logoData.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "radial-gradient(circle at 30% 20%, #0a1a4a 0%, #040d25 60%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 4, color: "#8a93b0", textTransform: "uppercase" }}>
          {siteConfig.tagline}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt="" width={640} height={250} style={{ marginTop: 28, objectFit: "contain" }} />
        <div style={{ display: "flex", fontSize: 34, color: "#c7ccd8", marginTop: 36, maxWidth: 900 }}>
          Software-as-a-service and service-as-a-service that turn data into decisions.
        </div>
        <div style={{ display: "flex", marginTop: 48, gap: 16 }}>
          <div style={{ display: "flex", height: 10, width: 120, borderRadius: 999, background: "#244fd0" }} />
          <div style={{ display: "flex", height: 10, width: 60, borderRadius: 999, background: "#4d7cff" }} />
          <div style={{ display: "flex", height: 10, width: 30, borderRadius: 999, background: "#1a3a9e" }} />
        </div>
      </div>
    ),
    { ...size },
  );
}
