export const FIRESTORE_LIMITS = { reads: 50_000, writes: 20_000, deletes: 20_000 } as const;
export const CLOUDINARY_FREE_CREDITS = 25;

export type MonitoringIssue = "api_disabled" | "permissions" | "token" | "query" | "unavailable";

export type CloudinaryUsageMetrics={
  credits:number|null;
  storage:number|null;
  bandwidth:number|null;
  transformations:number|null;
  resources:number|null;
  derivedResources:number|null;
};

export type ServiceUsage = {
  checkedAt: string;
  firestoreIssue: MonitoringIssue | null;
  firestore: {
    since: string;
    reads: number | null;
    writes: number | null;
    deletes: number | null;
  } | null;
  cloudinary: (CloudinaryUsageMetrics & {
    limit:number;
    previous: (CloudinaryUsageMetrics & {date:string}) | null;
  }) | null;
};

