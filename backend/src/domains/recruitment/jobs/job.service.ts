import CacheProvider from '@infrastructure/cache/cache';
import { Error404NotFound } from '@shared/errors/errors';

import { JOB_STATUS } from './job.options';
import JobRepository from './job.repository';
import NotionProvider from './notion.gateway';
import type { Job } from './job.types';

class JobService {
  static CACHE_PREFIX = 'jobs';
  static CACHE_TTL = 900; // 15 minutes in seconds
  static JOBS_TIME_ZONE = 'Australia/Melbourne';

  static buildCacheKey = (...segments: string[]) =>
    `${this.CACHE_PREFIX}:${segments.join(':')}:${this.getDateKey() ?? 'unknown-day'}`;

  static getDateKey = (value: Date | string | number = new Date()) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;

    // en-CA writes dates as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.JOBS_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  };

  static hasCloseDatePassed = (
    closeDate: Date | string | number,
    now = new Date()
  ) => {
    const closeDateKey = this.getDateKey(closeDate);
    const currentDateKey = this.getDateKey(now);

    if (!closeDateKey || !currentDateKey) return false;
    return currentDateKey > closeDateKey;
  };

  static sanitizeJob = (job: Job, now = new Date()): Job => {
    if (job?.Status?.toUpperCase() !== JOB_STATUS.OPEN) return job;
    if (!this.hasCloseDatePassed(job['Close Date'] as string, now)) return job;

    return {
      ...job,
      Status: JOB_STATUS.CLOSED,
    };
  };

  static sanitizeJobs = (jobs: Job[], now = new Date()) =>
    jobs.map((job) => this.sanitizeJob(job, now));

  static fetchAll = async () => {
    const cacheKey = this.buildCacheKey('all');
    return await CacheProvider.getOrSet(
      cacheKey,
      async () => {
        const jobs = await JobRepository.findAll();
        if (jobs.length === 0) return CacheProvider.SKIP_CACHE;
        return this.sanitizeJobs(jobs);
      },
      this.CACHE_TTL
    );
  };

  static fetchByStatus = async (status: string) => {
    const cacheKey = this.buildCacheKey('status', status);
    return await CacheProvider.getOrSet(
      cacheKey,
      async () => {
        const jobs = await this.fetchAll();
        if (jobs.length === 0) return CacheProvider.SKIP_CACHE;
        return jobs.filter(
          (job) => job.Status?.toUpperCase() === status.toUpperCase()
        );
      },
      this.CACHE_TTL
    );
  };

  static fetchOpen = async () => await this.fetchByStatus(JOB_STATUS.OPEN);

  static fetchByNotionId = async (notionId: string) => {
    const cacheKey = this.buildCacheKey('notionId', notionId);
    const job = await CacheProvider.getOrSet(
      cacheKey,
      async () => {
        const jobs = await this.fetchAll();
        return (
          jobs.find((candidate) => candidate.notionId === notionId) ?? null
        );
      },
      this.CACHE_TTL
    );
    if (!job) throw new Error404NotFound('Job listing not found');
    return job;
  };

  static fetchByRoleType = async (roleType: string) => {
    const cacheKey = this.buildCacheKey('roleType', roleType);
    return await CacheProvider.getOrSet(
      cacheKey,
      async () => {
        const jobs = await this.fetchAll();
        if (jobs.length === 0) return CacheProvider.SKIP_CACHE;
        const target = roleType.toLowerCase();
        return jobs.filter((job) =>
          (job['Role Type'] || []).some(
            (currentRoleType) => currentRoleType.toLowerCase() === target
          )
        );
      },
      this.CACHE_TTL
    );
  };

  static invalidateCache = async () => {
    // First, because it cannot fail and the shared cache can
    NotionProvider.clearMetaCache();
    await CacheProvider.invalidate(`${this.CACHE_PREFIX}:*`);
  };
}

export default JobService;
