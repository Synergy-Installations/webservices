/**
 * Keeps the server from calling itself or its neighbours when a company
 * enters an address: neither one that is internal by name or number, nor one
 * that only turns out to be so when it is looked up. Server only.
 */
import dns from "node:dns";
import { request } from "node:https";
import net from "node:net";

const INTERNAL = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  INTERNAL.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 96],
  // Other ways to write an IPv4 address, internal ones too.
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2001::", 23],
  ["2002::", 16],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  INTERNAL.addSubnet(address, prefix, "ipv6");
}

/** Everything that is no address of the public internet, also nonsense. */
export function isInternalAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0];
  const version = net.isIP(ip);
  if (!version) return true;
  // An IPv4 address in the clothes of an IPv6 one counts as what it is.
  return INTERNAL.check(ip, version === 4 ? "ipv4" : "ipv6");
}

export class AddressRefused extends Error {
  constructor() {
    super("This address is not on the public internet");
    this.name = "AddressRefused";
  }
}

/**
 * For `https.request`: looks up the name and hands over only public
 * addresses. It is the connection itself that asks, so nobody can answer
 * with another address in between.
 */
export const publicLookup: net.LookupFunction = (
  hostname,
  options,
  callback
) => {
  dns.lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) {
      callback(error, "", 0);
      return;
    }
    if (
      !found.length ||
      found.some(({ address }) => isInternalAddress(address))
    ) {
      callback(new AddressRefused(), "", 0);
      return;
    }
    if (options.all) callback(null, found);
    else callback(null, found[0].address, found[0].family);
  });
};

const TIMEOUT_MS = 8_000;

/**
 * Sends a text to an address of a company and answers with the status. Only
 * https on its usual port; a redirect is not followed, because it could lead
 * anywhere. Throws AddressRefused, or what the network says.
 */
export function postPublic(
  address: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs = TIMEOUT_MS
): Promise<number> {
  const url = new URL(address);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    url.protocol !== "https:" ||
    (url.port && url.port !== "443") ||
    url.username ||
    url.password ||
    (net.isIP(host) && isInternalAddress(host))
  ) {
    return Promise.reject(new AddressRefused());
  }
  return new Promise((resolve, reject) => {
    const sent = request(
      url,
      {
        method: "POST",
        headers: {
          ...headers,
          "content-length": String(Buffer.byteLength(body)),
        },
        lookup: publicLookup,
        timeout: timeoutMs,
        // No connection that was made for something else.
        agent: false,
      },
      (response) => {
        resolve(response.statusCode ?? 0);
        // What it says is of no interest.
        response.destroy();
      }
    );
    const timer = setTimeout(
      () => sent.destroy(new Error("No answer in time")),
      timeoutMs
    );
    sent.on("timeout", () => sent.destroy(new Error("No answer in time")));
    sent.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    sent.on("close", () => clearTimeout(timer));
    sent.end(body);
  });
}
