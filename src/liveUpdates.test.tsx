import { act, cleanup, render } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCompanyLiveUpdates } from "./liveUpdates";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners = new Map<string, (event: { data: string }) => void>();
  onerror: (() => void) | null = null;
  closed = false;

  constructor(readonly url: string, readonly options: { withCredentials: boolean }) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(name: string, callback: EventListenerOrEventListenerObject) {
    this.listeners.set(name, callback as unknown as (event: { data: string }) => void);
  }

  close() { this.closed = true; }
  emit(name: string, payload: unknown = {}) {
    this.listeners.get(name)?.({ data: JSON.stringify(payload) });
  }
}

function Harness({ companyId, queryClient }: { companyId: string; queryClient: QueryClient }) {
  useCompanyLiveUpdates(companyId, queryClient);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("live updates", () => {
  it("does not query on a timer; invalidates only after relevant events", async () => {
    const queryClient = new QueryClient();
    const invalidated = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
    render(<Harness companyId="company-a" queryClient={queryClient} />);
    const source = FakeEventSource.instances[0];
    expect(source.url).toBe("http://localhost:3000/api/v1/companies/company-a/events/");
    expect(source.options.withCredentials).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(invalidated).not.toHaveBeenCalled();

    act(() => source.emit("change", { kind: "order" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(75); });
    expect(invalidated.mock.calls.map(([options]) => options?.queryKey)).toEqual([
      ["orders", "company-a"], ["dashboard", "company-a"], ["notifications", "company-a"],
    ]);
    invalidated.mockClear();

    act(() => source.emit("change", { kind: "message", conversation_id: 12, direction: "in" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(75); });
    expect(invalidated.mock.calls.map(([options]) => options?.queryKey)).toEqual([
      ["conversations", "company-a"], ["conversation", "company-a"],
      ["messages", "company-a", 12], ["notifications", "company-a"],
    ]);
    invalidated.mockClear();

    act(() => source.emit("change", { kind: "read" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(75); });
    expect(invalidated.mock.calls.map(([options]) => options?.queryKey)).toEqual([
      ["notifications", "company-a"], ["conversations", "company-a"],
    ]);
  });

  it("resynchronizes on reconnect and closes old company streams", async () => {
    const queryClient = new QueryClient();
    const invalidated = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
    const view = render(<Harness companyId="company-a" queryClient={queryClient} />);
    const first = FakeEventSource.instances[0];
    act(() => first.onerror?.());
    expect(first.closed).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    const second = FakeEventSource.instances[1];
    act(() => second.emit("ready"));
    await act(async () => { await vi.advanceTimersByTimeAsync(75); });
    expect(invalidated.mock.calls.map(([options]) => options?.queryKey)).toContainEqual(["notifications", "company-a"]);
    view.rerender(<Harness companyId="company-b" queryClient={queryClient} />);
    expect(second.closed).toBe(true);
    expect(FakeEventSource.instances[2].url).toContain("/companies/company-b/events/");
    view.unmount();
    expect(FakeEventSource.instances[2].closed).toBe(true);
  });
});
