// Structural + behavioural tests for the IP classifier (D-84; approved Phase 12.4B.1–B.6).
// The production policy tables are verified against an independently transcribed IANA
// snapshot (IPv4 special-purpose Last-Updated 2025-10-09; IPv6 special-purpose 2025-10-09;
// IPv4 address space 2025-10-10; fetched from iana.org on 2026-11-17) using exact BigInt
// interval arithmetic: full CIDR containment, pairwise disjointness and complete space
// partition — representative probes only bind the function to the tables.
// No network access, no external dependency.

import { describe, expect, it } from "vitest";
import {
  IPV4_ALLOWED_TABLE,
  IPV6_BLOCKED_TABLE,
  ipv4ToBigInt,
  isGlobalUnicastIp,
  mappedV4,
  parseV6,
} from "@/lib/security/ip-classifier";

const MAX4 = (1n << 32n) - 1n;
const BAND6_START = 0x2000n << 112n;
const BAND6_END = (0x4000n << 112n) - 1n;

const v4 = (ip: string): bigint => {
  const value = ipv4ToBigInt(ip);
  if (value === null) throw new Error(`bad IPv4 literal in test data: ${ip}`);
  return value;
};

const dot = (n: bigint): string =>
  `${(n >> 24n) & 255n}.${(n >> 16n) & 255n}.${(n >> 8n) & 255n}.${n & 255n}`;

const hex6 = (n: bigint): string => {
  const groups: string[] = [];
  for (let i = 7; i >= 0; i--) groups.push(((n >> BigInt(i * 16)) & 0xffffn).toString(16));
  return groups.join(":");
};

const intersects = (a: readonly [bigint, bigint], b: readonly [bigint, bigint]): boolean =>
  a[0] <= b[1] && b[0] <= a[1];

const contains = (outer: readonly [bigint, bigint], inner: readonly [bigint, bigint]): boolean =>
  outer[0] <= inner[0] && inner[1] <= outer[1];

// ─── Independent transcription: excluded IPv4 blocks E1–E18 (owner-approved, B.2/B.5) ───
const E_BLOCKS: readonly (readonly [string, string, string])[] = [
  ["0.0.0.0", "0.255.255.255", "E1 this-network"],
  ["10.0.0.0", "10.255.255.255", "E2 private"],
  ["100.64.0.0", "100.127.255.255", "E3 CGNAT"],
  ["127.0.0.0", "127.255.255.255", "E4 loopback"],
  ["169.254.0.0", "169.254.255.255", "E5 link-local/metadata"],
  ["172.16.0.0", "172.31.255.255", "E6 private"],
  ["192.0.0.0", "192.0.0.255", "E7 IETF protocol assignments"],
  ["192.0.2.0", "192.0.2.255", "E8 TEST-NET-1"],
  ["192.31.196.0", "192.31.196.255", "E9 AS112-v4"],
  ["192.52.193.0", "192.52.193.255", "E10 AMT"],
  ["192.88.99.0", "192.88.99.255", "E11 deprecated 6to4 relay"],
  ["192.168.0.0", "192.168.255.255", "E12 private"],
  ["192.175.48.0", "192.175.48.255", "E13 direct delegation AS112"],
  ["198.18.0.0", "198.19.255.255", "E14 benchmarking"],
  ["198.51.100.0", "198.51.100.255", "E15 TEST-NET-2"],
  ["203.0.113.0", "203.0.113.255", "E16 TEST-NET-3"],
  ["224.0.0.0", "239.255.255.255", "E17 multicast"],
  ["240.0.0.0", "255.255.255.255", "E18 reserved/broadcast"],
];
const E_INTERVALS = E_BLOCKS.map(([s, e]) => [v4(s), v4(e)] as const);

// ─── Independent transcription: IANA IPv4 special-purpose snapshot (25 rows) ───
const V4_SNAPSHOT: readonly (readonly [string, string, string])[] = [
  ["0.0.0.0", "0.255.255.255", "0.0.0.0/8"],
  ["0.0.0.0", "0.0.0.0", "0.0.0.0/32"],
  ["10.0.0.0", "10.255.255.255", "10.0.0.0/8"],
  ["100.64.0.0", "100.127.255.255", "100.64.0.0/10"],
  ["127.0.0.0", "127.255.255.255", "127.0.0.0/8"],
  ["169.254.0.0", "169.254.255.255", "169.254.0.0/16"],
  ["172.16.0.0", "172.31.255.255", "172.16.0.0/12"],
  ["192.0.0.0", "192.0.0.255", "192.0.0.0/24"],
  ["192.0.0.0", "192.0.0.7", "192.0.0.0/29"],
  ["192.0.0.8", "192.0.0.8", "192.0.0.8/32"],
  ["192.0.0.9", "192.0.0.9", "192.0.0.9/32"],
  ["192.0.0.10", "192.0.0.10", "192.0.0.10/32"],
  ["192.0.0.170", "192.0.0.171", "NAT64/DNS64 discovery"],
  ["192.0.2.0", "192.0.2.255", "192.0.2.0/24 TEST-NET-1"],
  ["192.31.196.0", "192.31.196.255", "192.31.196.0/24 AS112-v4"],
  ["192.52.193.0", "192.52.193.255", "192.52.193.0/24 AMT"],
  ["192.88.99.0", "192.88.99.255", "192.88.99.0/24 deprecated 6to4"],
  ["192.88.99.2", "192.88.99.2", "192.88.99.2/32 6a44 relay"],
  ["192.168.0.0", "192.168.255.255", "192.168.0.0/16"],
  ["192.175.48.0", "192.175.48.255", "192.175.48.0/24 direct delegation AS112"],
  ["198.18.0.0", "198.19.255.255", "198.18.0.0/15 benchmarking"],
  ["198.51.100.0", "198.51.100.255", "198.51.100.0/24 TEST-NET-2"],
  ["203.0.113.0", "203.0.113.255", "203.0.113.0/24 TEST-NET-3"],
  ["240.0.0.0", "255.255.255.255", "240.0.0.0/4 reserved"],
  ["255.255.255.255", "255.255.255.255", "255.255.255.255/32 limited broadcast"],
];

// ─── Independent transcription: IANA IPv6 special-purpose snapshot (25 rows) ───
const cidr6 = (address: string, prefix: number): readonly [bigint, bigint] => {
  const value = parseV6(address);
  if (value === null) throw new Error(`bad IPv6 literal in test data: ${address}`);
  const shift = 128n - BigInt(prefix);
  const start = (value >> shift) << shift;
  return [start, start | ((1n << shift) - 1n)];
};

const V6_SNAPSHOT: readonly (readonly [string, number, string])[] = [
  ["::1", 128, "Loopback"],
  ["::", 128, "Unspecified"],
  ["::ffff:0:0", 96, "IPv4-mapped (semantic exception, B.4)"],
  ["64:ff9b::", 96, "Well-known NAT64"],
  ["64:ff9b:1::", 48, "Local-use NAT64"],
  ["100::", 64, "Discard-only"],
  ["100:0:0:1::", 64, "Dummy IPv6 prefix (RFC9780)"],
  ["2001::", 23, "IETF Protocol Assignments"],
  ["2001::", 32, "TEREDO"],
  ["2001:1::1", 128, "PCP Anycast"],
  ["2001:1::2", 128, "TURN Anycast"],
  ["2001:1::3", 128, "DNS-SD Anycast"],
  ["2001:2::", 48, "Benchmarking"],
  ["2001:3::", 32, "AMT"],
  ["2001:4:112::", 48, "AS112-v6"],
  ["2001:10::", 28, "Deprecated ORCHID"],
  ["2001:20::", 28, "ORCHIDv2"],
  ["2001:30::", 28, "Drone Remote ID DETs"],
  ["2001:db8::", 32, "Documentation"],
  ["2002::", 16, "6to4"],
  ["2620:4f:8000::", 48, "Direct Delegation AS112"],
  ["3fff::", 20, "Documentation (RFC9637)"],
  ["5f00::", 16, "SRv6 SIDs"],
  ["fc00::", 7, "Unique-Local"],
  ["fe80::", 10, "Link-Local"],
];

// Complement of the blocked intervals inside the 2000::/3 allow-band (exact BigInt math).
const v6AllowedSegments = (): readonly (readonly [bigint, bigint])[] => {
  const inside = IPV6_BLOCKED_TABLE.filter(([s, e]) => s <= BAND6_END && e >= BAND6_START)
    .map(([s, e]): [bigint, bigint] => [s < BAND6_START ? BAND6_START : s, e > BAND6_END ? BAND6_END : e])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const segments: (readonly [bigint, bigint])[] = [];
  let cursor = BAND6_START;
  for (const [s, e] of inside) {
    if (s > cursor) segments.push([cursor, s - 1n]);
    if (e >= cursor) cursor = e + 1n;
  }
  if (cursor <= BAND6_END) segments.push([cursor, BAND6_END]);
  return segments;
};

// ─── Approved mapped-IPv6 matrix (B.5 corrections + B.6 notation fixes applied) ───
describe("IPv4-mapped IPv6 policy (semantic exception, B.4–B.6)", () => {
  it.each([
    ["::ffff:0:0", false],
    ["::ffff:0.0.0.0", false],
    ["::ffff:ffff:ffff", false],
    ["::1:0:0", false],
    ["::ffff:1:0", false],
    ["::ffff:10.0.0.1", false],
    ["::ffff:1.0.0.0", true],
    ["::ffff:8.8.8.8", true],
  ])("%s → %s", (address, expected) => {
    expect(isGlobalUnicastIp(address)).toBe(expected);
  });

  it("delegates mapped members to the IPv4 policy (mappedV4 extraction), not to the IPv6 fallback", () => {
    // An ALLOW result for ::ffff:8.8.8.8 can only come from IPv4 delegation:
    // the IPv6 fallback path (band check) would DENY every mapped address.
    expect(mappedV4(parseV6("::ffff:8.8.8.8")!)).toBe("8.8.8.8");
    expect(isGlobalUnicastIp("::ffff:8.8.8.8")).toBe(true);
    // Blocked-embedded addresses are denied by the IPv4 rules through the same path.
    expect(mappedV4(parseV6("::ffff:224.0.0.1")!)).toBe("224.0.0.1");
    expect(isGlobalUnicastIp("::ffff:224.0.0.1")).toBe(false);
    expect(mappedV4(parseV6("::ffff:1:0")!)).toBe("0.1.0.0");
    expect(isGlobalUnicastIp("::ffff:1:0")).toBe(false);
    // Regression guard for the decimal/hex embedded-IPv4 conversion bug (B.5/B.7):
    // the embedded address must be exactly 10.0.0.1 (the bug produced 37.96.0.1, which
    // then fell into allowed segment A2 and was wrongly ACCEPTED).
    expect(mappedV4(parseV6("::ffff:10.0.0.1")!)).toBe("10.0.0.1");
    expect(isGlobalUnicastIp("::ffff:10.0.0.1")).toBe(false);
  });

  it("ordinary non-mapped IPv6 addresses with dotted tails follow the non-mapped path", () => {
    // ::1.2.3.4 embeds 1.2.3.4 WITHOUT the ::ffff/96 prefix: group 6 is 0, not 0xffff,
    // so mappedV4 must return null and the address must be decided by the IPv6 rules
    // (band 2000::/3) — it is far outside the band, so DENY via IPv6 fallback.
    expect(parseV6("::1.2.3.4")).toBe(parseV6("::0102:0304"));
    expect(mappedV4(parseV6("::1.2.3.4")!)).toBeNull();
    expect(isGlobalUnicastIp("::1.2.3.4")).toBe(false);
    expect(isGlobalUnicastIp("::ffff:ffff:1.2.3.4")).toBe(false);
    // A dotted tail under the real global unicast space is ordinary IPv6, still allowed:
    expect(parseV6("2606:4700::132:147")).not.toBeNull();
    expect(isGlobalUnicastIp("2606:4700::132:147")).toBe(true);
  });

  it("notation equivalence and non-mapped rejection", () => {
    expect(parseV6("::ffff:0:0")).toBe(parseV6("::ffff:0.0.0.0"));
    expect(parseV6("::FFFF:8.8.8.8")).toBe(parseV6("::ffff:0808:0808"));
    // Non-mapped addresses never take the mapped path:
    expect(mappedV4(parseV6("::1:0:0")!)).toBeNull();
    expect(mappedV4(parseV6("2000::1")!)).toBeNull();
    expect(mappedV4(parseV6("fe80::1")!)).toBeNull();
  });

  it("leading-zero dotted IPv4 octets are rejected as ambiguous (no decimal/octal guessing)", () => {
    for (const bad of ["0177.0.0.1", "010.0.0.1", "00.0.0.0", "1.0177.0.1", "1.2.3.004"]) {
      expect(isGlobalUnicastIp(bad)).toBe(false);
    }
    // Canonical zero octets remain valid (single "0" is not a leading-zero ambiguity).
    expect(isGlobalUnicastIp("::ffff:0.0.0.0")).toBe(false);
    expect(isGlobalUnicastIp("0.0.0.0")).toBe(false);
    expect(isGlobalUnicastIp("127.0.0.1")).toBe(false);
    expect(isGlobalUnicastIp("8.8.8.8")).toBe(true);
  });
});

// ─── IPv4 structural policy (full-space interval math + function binding) ───
describe("IPv4 structural policy (deny-by-default complement)", () => {
  const allowed = IPV4_ALLOWED_TABLE.map(([s, e, name]) => ({ s, e, name, kind: "A" as const }));
  const excluded = E_INTERVALS.map(([s, e], i) => ({ s, e, name: E_BLOCKS[i]![2], kind: "E" as const }));
  const merged = [...allowed, ...excluded].sort((a, b) => (a.s < b.s ? -1 : 1));

  it("allowed and excluded tables partition the entire IPv4 space with no gaps and no overlaps", () => {
    expect(merged).toHaveLength(16 + 18);
    expect(merged[0]!.s).toBe(0n);
    expect(merged.at(-1)!.e).toBe(MAX4);
    for (let i = 0; i < merged.length; i++) {
      expect(merged[i]!.s).toBeLessThanOrEqual(merged[i]!.e);
      if (i > 0) {
        expect(merged[i - 1]!.e + 1n).toBe(merged[i]!.s); // contiguity: no gaps, no overlaps
        if (merged[i - 1]!.kind === merged[i]!.kind) {
          // the ONLY permitted same-kind adjacency is multicast (E17) followed by
          // reserved/Class-E (E18) — no allowed segment exists between them
          expect(merged[i - 1]!.kind).toBe("E");
          expect(merged[i - 1]!.e).toBe(v4("239.255.255.255"));
          expect(merged[i]!.s).toBe(v4("240.0.0.0"));
        }
      }
    }
    for (let i = 0; i < merged.length; i++) {
      for (let j = i + 1; j < merged.length; j++) {
        expect(intersects([merged[i]!.s, merged[i]!.e], [merged[j]!.s, merged[j]!.e])).toBe(false);
      }
    }
  });

  it("the corrected A16 endpoint is 223.255.255.255 and multicast/Class E are fully excluded", () => {
    const allowedSorted = [...allowed].sort((a, b) => (a.s < b.s ? -1 : 1));
    const a16 = allowedSorted[15]!;
    expect(a16.s).toBe(v4("203.0.114.0"));
    expect(a16.e).toBe(v4("223.255.255.255"));
    const multicast = [v4("224.0.0.0"), v4("239.255.255.255")] as const;
    const classE = [v4("240.0.0.0"), v4("255.255.255.255")] as const;
    const e17 = excluded.find((b) => b.s === multicast[0])!;
    const e18 = excluded.find((b) => b.s === classE[0])!;
    expect(contains([e17.s, e17.e], multicast)).toBe(true);
    expect(contains([e18.s, e18.e], classE)).toBe(true);
    expect(isGlobalUnicastIp("224.0.0.1")).toBe(false);
    expect(isGlobalUnicastIp("239.255.255.254")).toBe(false);
    expect(isGlobalUnicastIp("240.0.0.1")).toBe(false);
    expect(isGlobalUnicastIp("255.255.255.255")).toBe(false);
  });

  it("all 25 IANA special-purpose snapshot rows are fully contained in excluded blocks", () => {
    for (const [s, e, name] of V4_SNAPSHOT) {
      const row = [v4(s), v4(e)] as const;
      const container = excluded.find((b) => contains([b.s, b.e], row));
      expect(container, `row ${name} not fully excluded`).toBeDefined();
    }
  });

  it("function classification agrees with the partition at every junction, interior and neighbour", () => {
    for (let i = 0; i < merged.length; i++) {
      const seg = merged[i]!;
      const expected = seg.kind === "A";
      expect(isGlobalUnicastIp(dot(seg.s))).toBe(expected);
      expect(isGlobalUnicastIp(dot(seg.e))).toBe(expected);
      expect(isGlobalUnicastIp(dot(seg.s + (seg.e - seg.s) / 2n))).toBe(expected);
      if (i > 0) expect(isGlobalUnicastIp(dot(seg.s - 1n))).toBe(merged[i - 1]!.kind === "A");
      if (i < merged.length - 1) expect(isGlobalUnicastIp(dot(seg.e + 1n))).toBe(merged[i + 1]!.kind === "A");
    }
  });

  it("deterministic random differential sample agrees with the policy table", () => {
    let state = 0x9e3779b9 | 0;
    const next = (): number => {
      state ^= state << 13;
      state >>>= 0;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
      return state >>> 0;
    };
    for (let i = 0; i < 4096; i++) {
      const n = BigInt(next());
      const expected = IPV4_ALLOWED_TABLE.some(([s, e]) => n >= s && n <= e);
      expect(isGlobalUnicastIp(dot(n))).toBe(expected);
    }
  });

  it("malformed inputs fail closed", () => {
    for (const bad of ["256.1.1.1", "1.2.3", "1.2.3.4.5", "", "abc"]) {
      expect(isGlobalUnicastIp(bad)).toBe(false);
    }
  });
});

// ─── IPv6 structural policy ───
describe("IPv6 structural policy", () => {
  it("blocked intervals are pairwise disjoint", () => {
    for (let i = 0; i < IPV6_BLOCKED_TABLE.length; i++) {
      for (let j = i + 1; j < IPV6_BLOCKED_TABLE.length; j++) {
        const a = [IPV6_BLOCKED_TABLE[i]![0], IPV6_BLOCKED_TABLE[i]![1]] as const;
        const b = [IPV6_BLOCKED_TABLE[j]![0], IPV6_BLOCKED_TABLE[j]![1]] as const;
        expect(intersects(a, b), `overlap: ${IPV6_BLOCKED_TABLE[i]![2]} vs ${IPV6_BLOCKED_TABLE[j]![2]}`).toBe(false);
      }
    }
  });

  it("every blocked interval is fully inside or fully outside the 2000::/3 band", () => {
    for (const [s, e] of IPV6_BLOCKED_TABLE) {
      const fullyInside = s >= BAND6_START && e <= BAND6_END;
      const fullyOutside = e < BAND6_START || s > BAND6_END;
      expect(fullyInside || fullyOutside).toBe(true);
    }
  });

  it("approved additions 2001::/23, 3fff::/20 and 2620:4f:8000::/48 fully cover the official rows", () => {
    const rows: readonly (readonly [string, number, string])[] = [
      ["2001::", 23, "2001::/23"],
      ["2001::", 32, "TEREDO"],
      ["2001:1::1", 128, "PCP Anycast"],
      ["2001:1::2", 128, "TURN Anycast"],
      ["2001:1::3", 128, "DNS-SD Anycast"],
      ["2001:2::", 48, "Benchmarking"],
      ["2001:3::", 32, "AMT"],
      ["2001:4:112::", 48, "AS112-v6"],
      ["2001:10::", 28, "Deprecated ORCHID"],
      ["2001:20::", 28, "ORCHIDv2"],
      ["2001:30::", 28, "Drone Remote ID DETs"],
      ["2001:db8::", 32, "Documentation"],
      ["2002::", 16, "6to4"],
      ["2620:4f:8000::", 48, "Direct Delegation AS112"],
      ["3fff::", 20, "Documentation RFC9637"],
    ];
    for (const [address, prefix, name] of rows) {
      const row = cidr6(address, prefix);
      const container = IPV6_BLOCKED_TABLE.find((b) => contains([b[0], b[1]], row));
      expect(container, `${name} not fully blocked`).toBeDefined();
    }
  });

  it("no special-purpose row leaks into the allowed region of the 2000::/3 band", () => {
    const allowedSegments = v6AllowedSegments();
    expect(allowedSegments.length).toBeGreaterThan(0);
    for (const [address, prefix, name] of V6_SNAPSHOT) {
      const row = cidr6(address, prefix);
      if (row[0] === 0xffffn << 32n) {
        // documented ::ffff:0:0/96 semantic exception: delegated to the IPv4 policy
        // (behaviour asserted in the mapped-matrix describe block)
        expect(intersects(row, [BAND6_START, BAND6_END])).toBe(false);
        expect(IPV6_BLOCKED_TABLE.some((b) => contains([b[0], b[1]], row))).toBe(false);
        continue;
      }
      for (const [s, e] of allowedSegments) {
        expect(intersects(row, [s, e]), `${name} leaks into an allowed segment`).toBe(false);
      }
    }
  });

  it("complement segments stay inside the band and their endpoints classify as allowed", () => {
    const allowedSegments = v6AllowedSegments();
    for (const [s, e] of allowedSegments) {
      expect(s >= BAND6_START && e <= BAND6_END).toBe(true);
      expect(isGlobalUnicastIp(hex6(s))).toBe(true);
      expect(isGlobalUnicastIp(hex6(e))).toBe(true);
    }
    expect(isGlobalUnicastIp("4000::")).toBe(false);
  });

  it("function probes cover every special-purpose family and normal global addresses", () => {
    const deny = [
      "::", "::1", "fe80::1", "ff02::1", "fc00::1", "fd00::1",
      "2001::1", "2001:1::1", "2001:1::2", "2001:1::3", "2001:2::1", "2001:3::1",
      "2001:4:112::1", "2001:10::1", "2001:20::1", "2001:30::1", "2001:db8::1",
      "2002::1", "2620:4f:8000::1", "3fff::1", "3fff:fff::1", "5f00::1",
      "100::1", "100:0:0:1::1", "64:ff9b::1", "64:ff9b:1::1",
      "::1:0:0", "::ffff:10.0.0.1", "::ffff:224.0.0.1", "::ffff:ffff:ffff",
      "::ffff:0:0", "::ffff:0.0.0.0", "::ffff:1:0",
    ];
    const allow = [
      "2606:4700::6810:84e5", "2000::1", "2001:500::1", "2001:db9::1",
      "2003::1", "3ffe::1", "3fff:8000::1",
      "::ffff:8.8.8.8", "::ffff:1.0.0.0",
    ];
    for (const address of deny) expect(isGlobalUnicastIp(address), address).toBe(false);
    for (const address of allow) expect(isGlobalUnicastIp(address), address).toBe(true);
  });
});
