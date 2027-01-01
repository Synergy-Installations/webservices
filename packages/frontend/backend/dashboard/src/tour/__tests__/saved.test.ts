import { afterEach, describe, expect, it, vi } from "vitest";
import { requestsApi } from "../../store/slices/api/requests";
import { makeStore } from "../../store/store";
import { onSaved } from "../saved";

/** Outside a browser an address needs its beginning. */
class PageRequest extends Request {
  constructor(address: string, init?: RequestInit) {
    super(new URL(address, "http://localhost"), init);
  }
}

const answer = (status: number) => {
  vi.stubGlobal("Request", PageRequest);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: status < 400 }, { status }))
  );
};

/** Asks, and closes the form in the same moment as the pages do. */
const askAndClose = async (store: ReturnType<typeof makeStore>) => {
  const asked = store.dispatch(
    requestsApi.endpoints.askFor.initiate({ submitId: "a", requests: [] })
  );
  await asked;
  asked.reset();
  await new Promise((resolve) => setTimeout(resolve, 20));
};

describe("noticing that something was saved", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("also when the form closes right after it", async () => {
    answer(200);
    const store = makeStore();
    const then = vi.fn();
    onSaved(store, ["askFor"], then);
    await askAndClose(store);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("not when it was refused or was something else", async () => {
    const store = makeStore();
    const [then, other] = [vi.fn(), vi.fn()];
    onSaved(store, ["askFor"], then);
    onSaved(store, ["addMessage"], other);
    answer(403);
    await askAndClose(store);
    expect(then).not.toHaveBeenCalled();
    answer(200);
    await askAndClose(store);
    expect(other).not.toHaveBeenCalled();
  });

  it("no longer after it was stopped", async () => {
    answer(200);
    const store = makeStore();
    const then = vi.fn();
    const stop = onSaved(store, ["askFor"], then);
    stop();
    await askAndClose(store);
    expect(then).not.toHaveBeenCalled();
  });
});
