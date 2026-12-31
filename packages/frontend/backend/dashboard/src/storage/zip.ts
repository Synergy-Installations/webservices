/**
 * Several files as one ZIP, written while it is being downloaded: one file
 * after the other goes through, so that a folder full of photos does not
 * have to fit into the memory of the server. Server only.
 */
import { AsyncResource } from "node:async_hooks";
import { Zip, ZipPassThrough } from "fflate";

export interface ZipEntry {
  /** With its folder: „Pläne/Belegung.pdf“. */
  name: string;
  open: () => Promise<Uint8Array | ReadableStream<Uint8Array>>;
}

/** Not allowed in names on Windows, or would lead out of the folder. */
const clean = (part: string): string =>
  part
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex -- they are what is not allowed
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^\.+|[. ]+$/g, "")
    .trim()
    .slice(0, 150) || "Datei";

/**
 * „Pläne/Belegung (2).pdf“, if there is one with this name already. Several
 * folders: one inside the other. `taken` has the names of an earlier call.
 */
export function zipNames(
  files: readonly { folder: string | readonly string[]; name: string }[],
  taken = new Set<string>()
): string[] {
  return files.map(({ folder, name }) => {
    const file = clean(name);
    const folders = [folder].flat().map(clean).join("/");
    const dot = file.lastIndexOf(".");
    const [base, end] =
      dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ""];
    for (let count = 1; ; count++) {
      const path = `${folders}/${base}${count > 1 ? ` (${count})` : ""}${end}`;
      // Windows does not tell „Plan“ from „plan“.
      if (taken.has(path.toLowerCase())) continue;
      taken.add(path.toLowerCase());
      return path;
    }
  });
}

/**
 * Files that cannot be opened are left out; `missing` then gets their names
 * and gives one more file that says so. If a file breaks off in the middle,
 * the download fails: half a file must not look like a whole one.
 */
export function zipStream(
  entries: readonly ZipEntry[],
  missing: (names: string[]) => { name: string; text: string }
): ReadableStream<Uint8Array> {
  async function* parts(): AsyncGenerator<Uint8Array, void, undefined> {
    let ready: Uint8Array[] = [];
    const take = () => {
      const now = ready;
      ready = [];
      return now;
    };
    const zip = new Zip((error, part) => {
      if (error) throw error;
      if (part.length) ready.push(part);
    });
    const begin = (name: string) => {
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      return entry;
    };
    const failed: string[] = [];
    for (const { name, open } of entries) {
      let content: Uint8Array | ReadableStream<Uint8Array>;
      try {
        content = await open();
      } catch (error) {
        console.error("ZIP_FILE_MISSING", error);
        failed.push(name);
        continue;
      }
      const entry = begin(name);
      if (content instanceof Uint8Array) {
        entry.push(content);
      } else {
        const reader = content.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          entry.push(value);
          yield* take();
        }
      }
      entry.push(new Uint8Array(0), true);
      yield* take();
    }
    if (failed.length) {
      const { name, text } = missing(failed);
      begin(name).push(new TextEncoder().encode(text), true);
    }
    zip.end();
    yield* take();
  }

  const all = parts();
  // The page reads on after the route has answered; the company of the
  // request still counts then.
  const next = AsyncResource.bind(() => all.next());
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await all.return(undefined);
    },
  });
}
