import { afterEach, expect, test, vi } from "vitest";
import { fetchClip } from "./fetchClip";

// The session module reads the address when it loads.
vi.hoisted(() => {
	Object.assign(globalThis, { location: { hash: "", pathname: "/", search: "" } });
});

afterEach(() => vi.unstubAllGlobals());

const storage = (token: string | null) => ({ getItem: () => token, setItem: () => {}, removeItem: () => {} });

test("downloads the clip signed in", async () => {
	vi.stubGlobal("localStorage", storage("tok"));
	const fetchMock = vi.fn(async () => new Response(new Blob(["clip"], { type: "video/webm" })));
	vi.stubGlobal("fetch", fetchMock);
	const blob = await fetchClip("https://server.test/api/highlights/1/download?exp=1&sig=x");
	expect(await blob.text()).toBe("clip");
	const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
	expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
});

test("a refusal comes back as the server's message", async () => {
	vi.stubGlobal("localStorage", storage(null));
	vi.stubGlobal("fetch", async () => Response.json({ error: "Downloading highlights is a Premium feature.", code: "premium" }, { status: 403 }));
	await expect(fetchClip("https://server.test/x")).rejects.toThrow("Downloading highlights is a Premium feature.");
});
