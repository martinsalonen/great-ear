/**
 * Staging looks different from production once installed: its own name
 * ("GE Staging" on the Home Screen), an amber icon, and "Staging · " in tab
 * titles. Staging and production run the same image, so this can't be
 * decided at build time: the page switches when /release.json says it runs
 * on staging (src/ui/buildInfo.ts).
 */
export interface Branding {
  manifest: string;
  /** The icon iPhones and iPads use for the Home Screen. */
  appleTouchIcon: string;
  /** The browser tab's icon. */
  icon: string;
  /** The Home Screen title on iPhones and iPads. */
  appTitle: string;
  /** Put before every tab title. */
  titlePrefix: string;
}

export const PRODUCTION_BRANDING: Branding = {
  manifest: "/manifest.json",
  appleTouchIcon: "/apple-touch-icon.png",
  icon: "/icon.svg",
  appTitle: "Great Ear",
  titlePrefix: "",
};

export const STAGING_BRANDING: Branding = {
  manifest: "/manifest-staging.json",
  appleTouchIcon: "/apple-touch-icon-staging.png",
  icon: "/icon-staging.svg",
  appTitle: "GE Staging",
  titlePrefix: "Staging · ",
};

/** The branding for where the page runs; anything but staging looks like production. */
export function brandingFor(environment: string | undefined): Branding {
  return environment === "staging" ? STAGING_BRANDING : PRODUCTION_BRANDING;
}

/**
 * Points the page's manifest, icons and Home Screen title at `branding`.
 *
 * iOS reads the icons and title when Add to Home Screen is tapped, so
 * switching those after load is enough. The app's name, though, comes from
 * the manifest, and Safari keeps the first one it loads: swapping the link
 * later still installed staging as "Great Ear". So index.html has no
 * manifest link, and this adds it, once the environment is known. Chrome
 * notices a manifest link added later.
 */
export function applyBranding(branding: Branding): void {
  const set = (selector: string, attribute: string, value: string) =>
    document.head.querySelector(selector)?.setAttribute(attribute, value);
  if (!document.head.querySelector('link[rel="manifest"]')) {
    const link = document.createElement("link");
    link.rel = "manifest";
    document.head.append(link);
  }
  set('link[rel="manifest"]', "href", branding.manifest);
  set('link[rel="apple-touch-icon"]', "href", branding.appleTouchIcon);
  set('link[rel="icon"]', "href", branding.icon);
  set('meta[name="apple-mobile-web-app-title"]', "content", branding.appTitle);
}
