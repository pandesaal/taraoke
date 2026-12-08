import { expect, test } from "vitest";
import { nextJob, removeJob, retryJob, updateJob, type QueuedJob } from "./uploadQueue";

const job = (id: string, status: QueuedJob["status"]): QueuedJob => ({ id, status });

test("next is the first waiting song, in the order added", () => {
	expect(nextJob([job("a", "done"), job("b", "failed"), job("c", "waiting"), job("d", "waiting")])?.id).toBe("c");
	expect(nextJob([job("a", "done")])).toBeNull();
});
test("updates one song", () => {
	expect(updateJob([job("a", "waiting"), job("b", "waiting")], "b", { status: "processing" })).toEqual([
		job("a", "waiting"),
		job("b", "processing"),
	]);
});
test("removes any song but the one processing", () => {
	const jobs = [job("a", "processing"), job("b", "waiting"), job("c", "failed")];
	expect(removeJob(jobs, "a")).toEqual(jobs);
	expect(removeJob(jobs, "b").map((j) => j.id)).toEqual(["a", "c"]);
});
test("retry puts a failed song back in line without its error", () => {
	expect(retryJob([{ ...job("a", "failed"), error: "boom" }], "a")).toEqual([job("a", "waiting")]);
	expect(retryJob([job("a", "done")], "a")).toEqual([job("a", "done")]);
});
