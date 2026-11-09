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
 * iOS reads these when Add to Home Screen is tapped, and Chrome notices a
 * new manifest link, so switching after load is enough.
 */
export function applyBranding(branding: Branding): void {
  const set = (selector: string, attribute: string, value: string) =>
    document.head.querySelector(selector)?.setAttribute(attribute, value);
  set('link[rel="manifest"]', "href", branding.manifest);
  set('link[rel="apple-touch-icon"]', "href", branding.appleTouchIcon);
  set('link[rel="icon"]', "href", branding.icon);
  set('meta[name="apple-mobile-web-app-title"]', "content", branding.appTitle);
}
