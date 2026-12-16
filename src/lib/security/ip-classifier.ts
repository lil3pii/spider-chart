// IP address classification for outbound AI provider connections (D-84 hardening).
// Approved policy (Phase 12.4B.1–B.6), verified against iana.org on 2026-11-17:
//  - IPv4 (blocklist-complement, DEFAULT-DENY): an address is usable ONLY inside one of
//    the 16 globally usable unicast segments A1–A16 below — the complement of the IANA
//    IPv4 Special-Purpose Address Registry (Last-Updated 2025-10-09, 25 rows, all covered)
//    plus multicast 224.0.0.0/4 and Class E 240.0.0.0/4. Honest limitation: allocation
//    status is NOT a criterion — unallocated addresses and any future special-purpose
//    carve-out inside these segments are accepted until the table is reviewed.
//  - IPv6 (allow-band 2000::/3 minus explicit special blocks): all 25 rows of the IANA
//    IPv6 Special-Purpose registry (Last-Updated 2025-10-09) are covered, including
//    wholesale 2001::/23 (IETF Protocol Assignments), 3fff::/20 (documentation) and
//    2620:4f:8000::/48 (AS112 direct delegation).
//  - IPv4-mapped IPv6 (::ffff:0:0/96) is a SEMANTIC EXCEPTION: prefix membership alone
//    never decides; the embedded IPv4 is extracted (mappedV4) and classified by the IPv4
//    policy (approved B.4; group-6 detection fixed in B.6 — the old check tested group 7).
// The exported tables are the single decision source and are verified structurally
// (exact BigInt interval arithmetic: full CIDR containment, disjointness, partition)
// against an independently transcribed registry snapshot in tests/unit/ip-classifier.test.ts.
// No external dependency.

export type NamedIpInterval = readonly [bigint, bigint, string];

const V4_NUM = (ip: string): number | null => {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    // Leading-zero octets are ambiguous (decimal vs octal in historic implementations):
    // reject them outright instead of choosing a base. Canonical dotted quads only.
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value;
};

/** Dotted-quad → BigInt (bits 31–0). Null for malformed input. */
export function ipv4ToBigInt(ip: string): bigint | null {
  const value = V4_NUM(ip);
  return value === null ? null : BigInt(value);
}

const v4Seg = (start: string, end: string, name: string): NamedIpInterval => {
  const s = V4_NUM(start);
  const e = V4_NUM(end);
  if (s === null || e === null || s > e) throw new Error(`invalid IPv4 policy row: ${start}-${end}`);
  return [BigInt(s), BigInt(e), name];
};

/** A1–A16: the ONLY usable IPv4 destinations (deny-by-default complement; B.2 corrected). */
export const IPV4_ALLOWED_TABLE: readonly NamedIpInterval[] = [
  v4Seg("1.0.0.0", "9.255.255.255", "A1"),
  v4Seg("11.0.0.0", "100.63.255.255", "A2"),
  v4Seg("100.128.0.0", "126.255.255.255", "A3"),
  v4Seg("128.0.0.0", "169.253.255.255", "A4"),
  v4Seg("169.255.0.0", "172.15.255.255", "A5"),
  v4Seg("172.32.0.0", "191.255.255.255", "A6"),
  v4Seg("192.0.1.0", "192.0.1.255", "A7"),
  v4Seg("192.0.3.0", "192.31.195.255", "A8"),
  v4Seg("192.31.197.0", "192.52.192.255", "A9"),
  v4Seg("192.52.194.0", "192.88.98.255", "A10"),
  v4Seg("192.88.100.0", "192.167.255.255", "A11"),
  v4Seg("192.169.0.0", "192.175.47.255", "A12"),
  v4Seg("192.175.49.0", "198.17.255.255", "A13"),
  v4Seg("198.20.0.0", "198.51.99.255", "A14"),
  v4Seg("198.51.101.0", "203.0.112.255", "A15"),
  v4Seg("203.0.114.0", "223.255.255.255", "A16"),
];

const v4Allowed = (ip: string): boolean => {
  const value = V4_NUM(ip);
  if (value === null) return false; // malformed → deny
  const point = BigInt(value);
  return IPV4_ALLOWED_TABLE.some(([start, end]) => point >= start && point <= end);
};

/** IPv6 parser producing a standard network-order 128-bit BigInt (handles :: and embedded IPv4). */
export function parseV6(raw: string): bigint | null {
  const text = raw.toLowerCase().split("%")[0]!;
  let left = text;
  let right = "";
  if (text.includes("::")) {
    const halves = text.split("::");
    if (halves.length !== 2) return null;
    left = halves[0]!;
    right = halves[1]!;
  }
  // Embedded IPv4 may only occupy the tail; convert it to two hex groups.
  const leftParts = left === "" ? [] : left.split(":");
  const rightParts = right === "" ? [] : right.split(":");
  const tail = rightParts.length > 0 ? rightParts : leftParts;
  const lastGroup = tail.at(-1) ?? "";
  if (lastGroup.includes(".")) {
    const v4 = V4_NUM(lastGroup);
    if (v4 === null) return null;
    // Hex serialization is required: the groups are re-parsed with parseInt(g, 16) below
    // (decimal strings here caused ::ffff:a.b.c.d to map to a WRONG address — B.5 finding).
    const expanded = [((v4 >> 16) & 0xffff).toString(16), (v4 & 0xffff).toString(16)];
    if (rightParts.length > 0) rightParts.splice(-1, 1, ...expanded);
    else if (leftParts.length > 0) leftParts.splice(-1, 1, ...expanded);
  }
  const groups = [...leftParts, ...rightParts].map((g) => parseInt(g, 16));
  if (groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  if (text.includes("::")) {
    // "::" alone (the unspecified address) legitimately expands to zero groups.
    if (groups.length > 7) return null;
    const zeros = Array.from({ length: 8 - groups.length }, () => 0);
    const full = [...groups.slice(0, leftParts.length), ...zeros, ...groups.slice(leftParts.length)];
    let value = 0n;
    for (const g of full) value = (value << 16n) | BigInt(g);
    return value;
  }
  if (groups.length !== 8) return null;
  let value = 0n;
  for (const g of groups) value = (value << 16n) | BigInt(g);
  return value;
}

/**
 * IPv4-mapped detection for a 128-bit network-order BigInt.
 * Bit layout (B.6-verified): bits 127–48 (groups 1–5) must be zero and bits 47–32
 * (group 6) must be 0xffff; bits 31–0 are the embedded IPv4. The pre-B.6 check tested
 * group 7 by mistake and never delegated normal mapped addresses to the IPv4 policy.
 */
export const mappedV4 = (value: bigint): string | null => {
  if (value >> 48n !== 0n) return null; // groups 1–5 must be zero
  if (((value >> 32n) & 0xffffn) !== 0xffffn) return null; // group 6 must be ffff
  const v4 = Number(value & 0xffffffffn); // embedded IPv4 (bits 31–0)
  return `${(v4 >>> 24) & 255}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`;
};

/** Explicit IPv6 special-purpose blocks (B.3/B.4 approved additions included). */
export const IPV6_BLOCKED_TABLE: readonly NamedIpInterval[] = [
  [0n, 0n, "unspecified (::/128)"],
  [1n, 1n, "loopback (::1/128)"],
  [0x64ff9bn << 96n, (0x64ff9bn << 96n) | ((1n << 32n) - 1n), "well-known NAT64 (64:ff9b::/96)"],
  [(0x64ff9bn << 96n) | (1n << 80n), (0x64ff9bn << 96n) | (1n << 80n) | ((1n << 80n) - 1n), "local-use NAT64 (64:ff9b:1::/48)"],
  [0x100n << 64n, (0x100n << 64n) | ((1n << 64n) - 1n), "discard-only (100::/64)"],
  [(0x100n << 112n) | (1n << 48n), (0x100n << 112n) | (1n << 48n) | ((1n << 64n) - 1n), "dummy IPv6 prefix (100:0:0:1::/64)"],
  [0x2001n << 112n, (0x2001n << 112n) | ((1n << 105n) - 1n), "IETF Protocol Assignments (2001::/23)"],
  [(0x20010db8n << 96n), (0x20010db8n << 96n) | ((1n << 96n) - 1n), "documentation (2001:db8::/32)"],
  [0x2002n << 112n, (0x2002n << 112n) | ((1n << 112n) - 1n), "6to4 (2002::/16)"],
  [(0x2620n << 112n) | (0x4fn << 96n) | (0x8000n << 80n), (0x2620n << 112n) | (0x4fn << 96n) | (0x8000n << 80n) | ((1n << 80n) - 1n), "direct delegation AS112 (2620:4f:8000::/48)"],
  [0x3fffn << 112n, (0x3fffn << 112n) | ((1n << 108n) - 1n), "documentation (3fff::/20)"],
  [0x5f00n << 112n, (0x5f00n << 112n) | ((1n << 112n) - 1n), "SRv6 SIDs (5f00::/16)"],
  [0xfc00n << 112n, (0xfdffn << 112n) | ((1n << 112n) - 1n), "unique-local (fc00::/7)"],
  [0xfe80n << 112n, (0xfebfn << 112n) | ((1n << 112n) - 1n), "link-local (fe80::/10)"],
  [0xff00n << 112n, (0xffffn << 112n) | ((1n << 112n) - 1n), "multicast (ff00::/8)"],
];

/** true = the address is global unicast and safe to connect to. false = blocked. */
export function isGlobalUnicastIp(ip: string): boolean {
  const value = parseV6(ip);
  if (value !== null) {
    // ::ffff:0:0/96 semantic exception (B.4): the embedded IPv4 decides.
    const mapped = mappedV4(value);
    if (mapped !== null) return v4Allowed(mapped);
    for (const [start, end] of IPV6_BLOCKED_TABLE) {
      if (value >= start && value <= end) return false;
    }
    // Allow-band: global unicast lives in 2000::/3.
    const high = value >> 112n;
    return high >= 0x2000n && high <= 0x3fffn;
  }
  if (!ip.includes(":")) return v4Allowed(ip);
  return false; // unparseable input is rejected
}

/** Validates every resolved address; returns the first blocked address for safe reporting. */
export function firstBlockedAddress(addresses: readonly string[]): string | null {
  for (const address of addresses) {
    if (!isGlobalUnicastIp(address)) return address;
  }
  return null;
}
