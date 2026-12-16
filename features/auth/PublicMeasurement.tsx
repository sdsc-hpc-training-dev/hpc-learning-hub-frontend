"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useSession } from "./SessionProvider";

// A statically rendered page cannot decide the runtime pilot mode.
export default function PublicMeasurement() {
  const { publicMode } = useSession();
  const path = usePathname();
  const src = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const website = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  if (
    !publicMode ||
    !src ||
    !website ||
    /^\/(?:account|my-learning)(?:\/|$)/.test(path)
  )
    return null;
  return (
    <Script src={src} data-website-id={website} strategy="afterInteractive" />
  );
}
