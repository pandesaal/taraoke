// Songs waiting to be made into karaoke, processed one at a time in the order added.

export type JobStatus = "waiting" | "processing" | "done" | "failed";

export interface QueuedJob {
	id: string;
	status: JobStatus;
	error?: string;
}

export function nextJob<T extends QueuedJob>(jobs: T[]): T | null {
	return jobs.find((job) => job.status === "waiting") ?? null;
}

export function updateJob<T extends QueuedJob>(jobs: T[], id: string, patch: Partial<T>): T[] {
	return jobs.map((job) => (job.id === id ? { ...job, ...patch } : job));
}

/** The one processing can't be removed: the pipeline can't be stopped midway. */
export function removeJob<T extends QueuedJob>(jobs: T[], id: string): T[] {
	return jobs.filter((job) => job.id !== id || job.status === "processing");
}

export function retryJob<T extends QueuedJob>(jobs: T[], id: string): T[] {
	return jobs.map((job) => {
		if (job.id !== id || job.status !== "failed") return job;
		const retried = { ...job, status: "waiting" as const };
		delete retried.error;
		return retried;
	});
}
