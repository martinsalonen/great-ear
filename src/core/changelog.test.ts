import { describe, expect, it } from "vitest";
import {
  LAST_EARLY_RELEASE,
  canListChanges,
  changeEntry,
  isEarlyRelease,
  publicChanges,
} from "./changelog";

describe("changeEntry", () => {
  it.each([
    ["feat: harmonic intervals (#84)", "feat", "Harmonic intervals"],
    ["fix(audio): stop the note", "fix", "Stop the note"],
    ["docs: record the A+ (#83)", "docs", "Record the A+"],
    ["chore(deps): Bump tone (#90)", "deps", "Bump tone"],
    ["ci: speed up the metrics job", "chore", "Speed up the metrics job"],
    ["refactor!: rename things", "chore", "Rename things"],
    ["Merge branch main", "chore", "Merge branch main"],
  ])("%s", (subject, kind, text) => {
    expect(changeEntry(subject)).toEqual({ kind, text });
  });
});

describe("isEarlyRelease", () => {
  it("covers the history up to the last early release, and nothing after", () => {
    expect(LAST_EARLY_RELEASE).toBe("v0.8.0");
    for (const tag of ["v0.1.0", "v0.7.1", "v0.8.0"]) {
      expect(isEarlyRelease(tag), tag).toBe(true);
    }
    for (const tag of ["v0.8.1", "v0.9.0", "v0.10.0", "v1.0.0"]) {
      expect(isEarlyRelease(tag), tag).toBe(false);
    }
  });
});

describe("publicChanges", () => {
  // Titles like the real ones from before v0.8.0, the kind the limit is for.
  const early = [
    "feat: interval quiz page with a sampled piano (#11)",
    "fix: stop the note when leaving the quiz page (#60)",
    "fix: keep no git credentials in the Claude review job (#20)",
    "fix: make the Claude review always post a summary comment (#22)",
    "docs: fill in credential expiry dates and the ban tool's token path (#30)",
    "docs: list every credential, with rotation and revocation (#29)",
    "chore: add manual release and rollback workflows for production (#18)",
  ];

  it("lists only features and reviewed fixes from early releases", () => {
    expect(publicChanges(early, true)).toEqual([
      { kind: "feat", text: "Interval quiz page with a sampled piano" },
      { kind: "fix", text: "Stop the note when leaving the quiz page" },
    ]);
  });

  it("lists every kind of change after that", () => {
    const later = [
      "feat: a what's new page (#87)",
      "docs: name where versions are pinned (#81)",
      "chore(deps): bump tone (#90)",
    ];
    expect(publicChanges(later, false).map((c) => c.kind)).toEqual([
      "feat",
      "docs",
      "deps",
    ]);
  });

  it("drops titles naming infrastructure or secrets, in any release", () => {
    for (const subject of [
      // Like a real title that got through the first, narrower list.
      "chore: let the dev server answer to test.marsal.io and devbox.marsal.io (#89)",
      "chore: open the app at devbox.local",
      "docs: a page at charts.marsal.io",
      // Under the public address, which the rule for other names skips.
      "chore: a test copy at test.ear.marsal.io",
      "docs: production at ear.marsal.io, staging at app-stg.marsal.io",
      // A staging name without its domain.
      "docs: what app-stg is for",
      "chore: open 10.20.0.0/24 to the dev server",
      "docs: copy the deploy script to the NAS",
      "chore: add runners 5 and 6",
      "fix: rotate the DNS token",
      "feat: lock down SSH from the VLAN",
      "docs: where the password lives",
      "docs: a new certificate for the proxy",
      "chore: new DNS records for the site",
      "docs: what deploy.sh checks",
      "docs: how the deploy script works",
      "chore: a firewall rule for the server",
    ]) {
      expect(publicChanges([subject], false), subject).toEqual([]);
    }
  });

  it("keeps titles naming only the site's own public address", () => {
    expect(
      publicChanges(["docs: production at ear.marsal.io (#71)"], false),
    ).toEqual([{ kind: "docs", text: "Production at ear.marsal.io" }]);
  });

  it("keeps titles naming the site's new address, greatear.app", () => {
    expect(
      publicChanges(
        [
          "feat: the app has moved to greatear.app; add it to your Home Screen again from there (#250)",
        ],
        false,
      ),
    ).toEqual([
      {
        kind: "feat",
        text: "The app has moved to greatear.app; add it to your Home Screen again from there",
      },
    ]);
  });

  it("skips empty lines", () => {
    expect(publicChanges(["", "  "], false)).toEqual([]);
  });
});

describe("canListChanges", () => {
  it("needs the last early release's tag, or there's no list", () => {
    expect(canListChanges(["v0.7.1", "v0.8.0", "v0.9.0"])).toBe(true);
    // No tags fetched: everything would look like it came after v0.8.0.
    expect(canListChanges([])).toBe(false);
    expect(canListChanges(["v0.9.0"])).toBe(false);
  });
});
