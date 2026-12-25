import crypto from 'crypto';

export type JobKind = 'video_generation' | 'movie_render';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BackgroundJob {
  id: string;
  ownerId: string;
  projectId: string;
  kind: JobKind;
  title: string;
  status: JobStatus;
  progress: number;
  message: string;
  outputUrl?: string;
  filename?: string;
  error?: string;
  meta?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

const jobs = new Map<string, BackgroundJob>();

export function createJob(params: {
  ownerId: string;
  projectId: string;
  kind: JobKind;
  title: string;
  message?: string;
  meta?: Record<string, unknown>;
}): BackgroundJob {
  const now = new Date().toISOString();
  const job: BackgroundJob = {
    id: `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    ownerId: params.ownerId,
    projectId: params.projectId,
    kind: params.kind,
    title: params.title,
    status: 'queued',
    progress: 0,
    message: params.message || 'Queued',
    meta: params.meta,
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(job.id, job);
  return job;
}

export function updateJob(id: string, patch: Partial<BackgroundJob>): BackgroundJob | undefined {
  const current = jobs.get(id);
  if (!current) return undefined;
  const updated: BackgroundJob = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  jobs.set(id, updated);
  return updated;
}

export function getJobForOwner(id: string, ownerId: string): BackgroundJob | undefined {
  const job = jobs.get(id);
  if (!job || job.ownerId !== ownerId) return undefined;
  return job;
}

export function listJobsForProject(projectId: string, ownerId: string): BackgroundJob[] {
  const list: BackgroundJob[] = [];
  for (const job of jobs.values()) {
    if (job.projectId === projectId && job.ownerId === ownerId) {
      list.push(job);
    }
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
