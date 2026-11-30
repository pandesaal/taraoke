import { expect, test } from "vitest";
import { newSingers } from "./joinNotices";

const p = (id: string, role: "host" | "singer") => ({ id, name: id, color: "#000", role, connected: true });
test("only new singers", () =>
	expect(newSingers(new Set(["a"]), [p("h", "host"), p("a", "singer"), p("b", "singer")]).map((x) => x.id)).toEqual(["b"]));
