import { companyFetch } from "@com.synergy/frontend-backend-dashboard/platform/chosenCompany";
import { appInfo, openInApp, saveInApp } from "./app";
import { fileName, linkUse } from "./links";

/**
 * Loads a file with the session of the page and hands it to the device. As a
 * download, because only then the server sends it itself; to look at it the
 * browser would be sent on to the storage, which a page may not read.
 */
async function handOver(
  link: { url: string; download: string | null },
  use: "open" | "save"
): Promise<void> {
  const url = new URL(link.url, location.origin);
  if (url.protocol !== "blob:") url.searchParams.set("download", "1");
  const answer = await companyFetch(url);
  if (!answer.ok) throw new Error(`file ${answer.status}`);
  const file = await answer.blob();
  const name = fileName({
    wanted: link.download,
    disposition: answer.headers.get("content-disposition"),
    url: link.url,
    type: file.type,
  });
  await (use === "save" ? saveInApp : openInApp)(file, name);
}

/**
 * Follows the links of the page as the app needs it: files go to the device,
 * pages stay in the window, everything else opens in the browser. `onFile`
 * hears when a file is on its way and whether it arrived.
 */
export function followLinks(
  onFile: (state: "loading" | "done" | "failed") => void
): () => void {
  let isLoading = false;
  const onClick = async (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    const link = target?.closest<HTMLAnchorElement>("a[href]");
    if (!link) return;
    const use = linkUse({
      href: link.href,
      origin: location.origin,
      hasDownload: link.hasAttribute("download"),
    });
    const isNewWindow = !!link.target && link.target !== "_self";
    if (use === "none" || (use === "page" && !isNewWindow)) return;

    event.preventDefault();
    // Next would load a public page into the app.
    event.stopPropagation();
    if (use === "page" || use === "outside") {
      // The app looks at every address and passes on what is not its own.
      location.assign(link.href);
      return;
    }
    if (isLoading) return;
    isLoading = true;
    onFile("loading");
    try {
      await handOver({ url: link.href, download: link.download }, use);
      onFile("done");
    } catch (error) {
      console.error("App: file", error);
      onFile("failed");
    } finally {
      isLoading = false;
    }
  };
  // Before React and Next see the click.
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}

/** Saves something that is already here; `false` in a normal browser. */
export function saveOnDevice(file: Blob, name: string): boolean {
  if (!appInfo()) return false;
  saveInApp(file, name).catch((error) => console.error("App: save", error));
  return true;
}
