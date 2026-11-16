// IP address classification for outbound AI provider connections (D-82 hardening).
// Policy: ALLOW-ONLY-GLOBAL-UNICAST. Everything else (private, loopback, link-local, multicast,
// unspecified, reserved, documentation, benchmarking, IPv4-mapped, NAT64, Teredo, 6to4, metadata)
// is rejected. Implemented internally with standard RFC ranges — no external dependency.
// Long-term option: a maintained library (ipaddr.js) if the ranges ever need to grow.

const V4_BLOCKED: [string, string, string][] = [
  ["0.0.0.0", "0.255.255.255", "this-network (0.0.0.0/8)"],
  ["10.0.0.0", "10.255.255.255", "private (10.0.0.0/8)"],
  ["100.64.0.0", "100.127.255.255", "carrier-grade NAT (100.64.0.0/10)"],
  ["127.0.0.0", "127.255.255.255", "loopback (127.0.0.0/8)"],
  ["169.254.0.0", "169.254.255.255", "link-local/metadata (169.254.0.0/16)"],
  ["172.16.0.0", "172.31.255.255", "private (172.16.0.0/12)"],
  ["192.0.0.0", "192.0.0.255", "IETF protocol assignments (192.0.0.0/24)"],
  ["192.0.2.0", "192.0.2.255", "documentation TEST-NET-1"],
  ["192.88.99.0", "192.88.99.255", "6to4 relay anycast (deprecated)"],
  ["192.168.0.0", "192.168.255.255", "private (192.168.0.0/16)"],
  ["198.18.0.0", "198.19.255.255", "benchmarking (198.18.0.0/15)"],
  ["198.51.100.0", "198.51.100.255", "documentation TEST-NET-2"],
  ["203.0.113.0", "203.0.113.255", "documentation TEST-NET-3"],
  ["224.0.0.0", "239.255.255.255", "multicast (224.0.0.0/4)"],
  ["240.0.0.0", "255.255.255.255", "reserved/broadcast (240.0.0.0/4)"],
];

const V4_NUM = (ip: string): number | null => {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value;
};

const v4Blocked = (ip: string): string | null => {
  const value = V4_NUM(ip);
  if (value === null) return "malformed IPv4";
  for (const [start, end, name] of V4_BLOCKED) {
    if (value >= V4_NUM(start)! && value <= V4_NUM(end)!) return name;
  }
  return null;
};

/** IPv6 parser producing a 128-bit BigInt (handles :: compression and embedded IPv4). */
function parseV6(raw: string): bigint | null {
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
    const expanded = [String((v4 >> 16) & 0xffff), String(v4 & 0xffff)];
    if (rightParts.length > 0) rightParts.splice(-1, 1, ...expanded);
    else if (leftParts.length > 0) leftParts.splice(-1, 1, ...expanded);
  }
  const groups = [...leftParts, ...rightParts].map((g) => parseInt(g, 16));
  if (groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  if (text.includes("::")) {
    if (groups.length === 0 || groups.length > 7) return null;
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

const V6_BLOCKED: [bigint, bigint, string][] = [
  [0n, 0n, "unspecified (::/128)"],
  [1n, 1n, "loopback (::1)"],
  [0x64ff9bn << 96n, 0x64ff9bn << 96n | ((1n << 96n) - 1n), "NAT64 (64:ff9b::/96)"],
  [0x100n << 64n, 0x100n << 64n | ((1n << 64n) - 1n), "discard-only (100::/64)"],
  [0x2001n << 96n, 0x2001n << 96n | 0xffffffffn, "Teredo (2001::/32)"],
  [0x20010db8n << 96n, 0x20010db8n << 96n | 0xffffffffffffffffn, "documentation (2001:db8::/32)"],
  [0x2002n << 112n, 0x2002n << 112n | ((1n << 112n) - 1n), "6to4 (2002::/16)"],
  [0xfc00n << 112n, 0xfdffn << 112n | ((1n << 112n) - 1n), "unique local (fc00::/7)"],
  [0xfe80n << 112n, 0xfebfn << 112n | ((1n << 112n) - 1n), "link-local (fe80::/10)"],
  [0xff00n << 112n, 0xffffn << 112n | ((1n << 112n) - 1n), "multicast (ff00::/8)"],
];

const mappedV4 = (value: bigint): string | null => {
  if (value >> 48n !== 0n) return null;
  const low32 = value & 0xffffffffn;
  if ((low32 >> 16n) !== 0xffffn) return null;
  const v4 = Number(low32 & 0xffffffffn);
  return `${(v4 >>> 24) & 255}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`;
};

/** true = the address is global unicast and safe to connect to. false = blocked. */
export function isGlobalUnicastIp(ip: string): boolean {
  const value = parseV6(ip);
  if (value !== null) {
    // IPv4-mapped IPv6: classify the embedded IPv4 address.
    const mapped = mappedV4(value);
    if (mapped !== null) return v4Blocked(mapped) === null;
    for (const [start, end] of V6_BLOCKED) {
      if (value >= start && value <= end) return false;
    }
    // Allow-only policy: global unicast lives in 2000::/3.
    return value >> 112n >= 0x2000n && value >> 112n <= 0x3fffn;
  }
  if (!ip.includes(":")) return v4Blocked(ip) === null;
  return false; // unparseable input is rejected
}

/** Validates every resolved address; returns the first blocked address for safe reporting. */
export function firstBlockedAddress(addresses: readonly string[]): string | null {
  for (const address of addresses) {
    if (!isGlobalUnicastIp(address)) return address;
  }
  return null;
}
