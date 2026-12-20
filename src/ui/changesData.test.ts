import { describe, expect, it } from "vitest";
import { changeGroups, parseChanges, type Changes } from "./changesData";

const list: Changes = {
  unreleased: [
    { kind: "feat", text: "Remember settings and stats" },
    { kind: "docs", text: "A note in the docs" },
  ],
  releases: [
    {
      version: "v0.8.0",
      date: "2026-11-09",
      entries: [
        { kind: "feat", text: "Harmonic intervals" },
        { kind: "docs", text: "Record the A+" },
      ],
    },
    {
      version: "v0.1.1",
      date: "2026-11-07",
      entries: [{ kind: "docs", text: "Record the first release" }],
    },
  ],
};

describe("parseChanges", () => {
  it("keeps a well-formed list as it is", () => {
    expect(parseChanges(JSON.parse(JSON.stringify(list)))).toEqual(list);
  });

  it("drops anything malformed, and needs a list of releases", () => {
    expect(parseChanges(undefined)).toBeNull();
    expect(parseChanges({ unreleased: [] })).toBeNull();
    expect(
      parseChanges({
        unreleased: [{ kind: "feat" }, { kind: "evil", text: "x" }, "y"],
        releases: [
          { version: "latest", date: "2026-11-09", entries: [] },
          { version: "v1.0.0", date: "yesterday", entries: [] },
          {
            version: "v1.0.0",
            date: "2026-11-09",
            entries: [{ kind: "fix", text: "  A fix  " }, { text: "no kind" }],
          },
        ],
      }),
    ).toEqual({
      unreleased: [],
      releases: [
        {
          version: "v1.0.0",
          date: "2026-11-09",
          entries: [{ kind: "fix", text: "A fix" }],
        },
      ],
    });
  });
});

describe("changeGroups", () => {
  it("shows new features and fixes by default, newest first", () => {
    expect(changeGroups(list, undefined, false)).toEqual([
      {
        title: "Not released yet",
        entries: [{ kind: "feat", text: "Remember settings and stats" }],
      },
      {
        title: "v0.8.0",
        date: "9 Nov 2026",
        entries: [{ kind: "feat", text: "Harmonic intervals" }],
      },
      // Only docs: nothing a tester notices, but the release is listed.
      { title: "v0.1.1", date: "7 Nov 2026", entries: [] },
    ]);
  });

  it("shows everything when asked to", () => {
    const groups = changeGroups(list, undefined, true);
    expect(groups.map((g) => g.entries.length)).toEqual([2, 2, 1]);
  });

  it("names the newest changes after the release that's running", () => {
    expect(changeGroups(list, "v0.9.0", false)[0]?.title).toBe("v0.9.0");
    // A version the list already has can't be the untagged changes.
    expect(changeGroups(list, "v0.8.0", false)[0]?.title).toBe(
      "Not released yet",
    );
  });

  it("dates the newest changes by their build once released, not before", () => {
    const built = "2026-12-10T23:05:22Z";
    expect(changeGroups(list, "v0.9.0", false, built)[0]?.date).toBe(
      "10 Dec 2026",
    );
    // Staging, or a release the list already has: no date on "Not released
    // yet", which would read as a release date.
    expect(
      changeGroups(list, undefined, false, built)[0]?.date,
    ).toBeUndefined();
    expect(changeGroups(list, "v0.8.0", false, built)[0]?.date).toBeUndefined();
    // Without a build time, the release is still named.
    const undated = changeGroups(list, "v0.9.0", false)[0];
    expect(undated?.title).toBe("v0.9.0");
    expect(undated?.date).toBeUndefined();
  });

  it("leaves out the newest group when nothing is waiting", () => {
    const released = { ...list, unreleased: [] };
    expect(changeGroups(released, "v0.8.0", false)[0]?.title).toBe("v0.8.0");
  });
});
