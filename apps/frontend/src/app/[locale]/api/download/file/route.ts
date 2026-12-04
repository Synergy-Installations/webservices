import { NextRequest, NextResponse } from "next/server";

/**
 * Download proxy for uploaded files (forces a download with a readable file
 * name). Only our own Bunny storage hosts may be fetched — previously any URL
 * was accepted, which made this an open proxy into arbitrary hosts.
 */
function allowedHosts(): string[] {
  const hosts = ["synergy-webservices-assets.b-cdn.net"];
  const pull = process.env.BUNNY_PULL_HOSTNAME;
  if (pull) {
    try {
      hosts.push(
        new URL(pull.startsWith("http") ? pull : `https://${pull}`).hostname
      );
    } catch {
      // ignore a malformed env value
    }
  }
  return hosts;
}

function isAllowed(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    allowedHosts().includes(url.hostname.toLowerCase())
  );
}

/** Safe Content-Disposition (no header injection, UTF-8 names supported). */
function contentDisposition(name: string): string {
  const clean = name.replace(/[\r\n"\\]/g, "").slice(0, 200) || "download";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const rawUrl = searchParams.get("url");
  const name = searchParams.get("name");

  if (!rawUrl || !name) {
    return new NextResponse("Missing url or name", { status: 400 });
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return new NextResponse("Invalid url", { status: 400 });
  }
  if (!isAllowed(url)) {
    return new NextResponse("Host not allowed", { status: 403 });
  }

  try {
    const response = await fetch(url, { redirect: "error" });
    if (!response.ok) throw new Error("Failed to fetch file");

    const headers = new Headers();
    for (const key of ["content-type", "content-length", "last-modified"]) {
      const value = response.headers.get(key);
      if (value) headers.set(key, value);
    }
    headers.set("Content-Disposition", contentDisposition(name));

    return new NextResponse(response.body, { status: 200, headers });
  } catch (error) {
    console.error("Download proxy error:", error);
    return new NextResponse("Error downloading file", { status: 500 });
  }
}
