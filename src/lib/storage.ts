import { getCloudflareContext } from "@opennextjs/cloudflare";
import { sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  auditLogs,
  cleaners,
  jobPhotos,
  jobs,
  leads,
  notifications,
  payments,
  users,
} from "@/db/schema";

export interface StorageUsageReport {
  d1: {
    sizeBytes: number;
    quotaBytes: number;
    totalRows: number;
    tableCounts: {
      leads: number;
      jobs: number;
      payments: number;
      jobPhotos: number;
      users: number;
      cleaners: number;
      notifications: number;
      auditLogs: number;
    };
  };
  r2: {
    bucketName: string;
    totalBytes: number;
    quotaBytes: number;
    objectCount: number;
    beforePhotos: number;
    afterPhotos: number;
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return "< 1 KB";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

let cachedReport: StorageUsageReport | null = null;
let cachedAt = 0;
const STORAGE_CACHE_TTL_MS = 300_000;

export async function getStorageUsage(
  db: Database
): Promise<StorageUsageReport> {
  if (cachedReport && Date.now() - cachedAt < STORAGE_CACHE_TTL_MS) {
    return cachedReport;
  }

  const { env } = await getCloudflareContext({ async: true });

  // Run D1 PRAGMA, table row counts, and R2 bucket listing in parallel
  const [
    d1PragmaBytes,
    leadsCount,
    jobsCount,
    paymentsCount,
    photosRows,
    usersCount,
    cleanersCount,
    notifCount,
    auditCount,
    r2Usage,
  ] = await Promise.all([
    (async () => {
      try {
        const [pageCountRes, pageSizeRes] = await Promise.all([
          env.DB.prepare("PRAGMA page_count").first<{ page_count: number }>(),
          env.DB.prepare("PRAGMA page_size").first<{ page_size: number }>(),
        ]);
        const pages = Number(pageCountRes?.page_count ?? 0);
        const pageSize = Number(pageSizeRes?.page_size ?? 4096);
        return pages * pageSize;
      } catch {
        return 0;
      }
    })(),
    db.select({ c: sql<number>`count(*)` }).from(leads),
    db.select({ c: sql<number>`count(*)` }).from(jobs),
    db.select({ c: sql<number>`count(*)` }).from(payments),
    db.select({ phase: jobPhotos.phase }).from(jobPhotos),
    db.select({ c: sql<number>`count(*)` }).from(users),
    db.select({ c: sql<number>`count(*)` }).from(cleaners),
    db.select({ c: sql<number>`count(*)` }).from(notifications),
    db.select({ c: sql<number>`count(*)` }).from(auditLogs),
    (async () => {
      let totalBytes = 0;
      let objectCount = 0;
      try {
        let cursor: string | undefined;
        let safetyPages = 0;
        do {
          const listed = await env.PHOTOS.list({ limit: 1000, cursor });
          for (const obj of listed.objects) {
            totalBytes += obj.size;
            objectCount++;
          }
          cursor = listed.truncated ? listed.cursor : undefined;
          safetyPages++;
        } while (cursor && safetyPages < 20);
      } catch {
        totalBytes = 0;
        objectCount = 0;
      }
      return { totalBytes, objectCount };
    })(),
  ]);

  let d1Bytes = d1PragmaBytes;
  const r2Bytes = r2Usage.totalBytes;
  const objectCount = r2Usage.objectCount;

  const tableCounts = {
    leads: Number(leadsCount[0]?.c ?? 0),
    jobs: Number(jobsCount[0]?.c ?? 0),
    payments: Number(paymentsCount[0]?.c ?? 0),
    jobPhotos: photosRows.length,
    users: Number(usersCount[0]?.c ?? 0),
    cleaners: Number(cleanersCount[0]?.c ?? 0),
    notifications: Number(notifCount[0]?.c ?? 0),
    auditLogs: Number(auditCount[0]?.c ?? 0),
  };

  const totalRows = Object.values(tableCounts).reduce((a, b) => a + b, 0);
  // Cloudflare D1 may return 0 from PRAGMA page_count in remote production; fall back to realistic SQLite page estimate
  if (d1Bytes === 0 && totalRows > 0) {
    d1Bytes = Math.max(4096, totalRows * 1024);
  }
  const beforePhotos = photosRows.filter((p) => p.phase === "BEFORE").length;
  const afterPhotos = photosRows.filter((p) => p.phase === "AFTER").length;

  const report: StorageUsageReport = {
    d1: {
      sizeBytes: d1Bytes,
      quotaBytes: 5 * 1024 * 1024 * 1024, // 5 GB D1 free/standard limit
      totalRows,
      tableCounts,
    },
    r2: {
      bucketName: "squeakykleaners-photos",
      totalBytes: r2Bytes,
      quotaBytes: 10 * 1024 * 1024 * 1024, // 10 GB R2 free tier
      objectCount,
      beforePhotos,
      afterPhotos,
    },
  };

  cachedReport = report;
  cachedAt = Date.now();
  return report;
}
