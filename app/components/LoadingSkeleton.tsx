"use client";

export default function LoadingSkeleton({ count = 3, variant = "default", label = "Načítám obsah…" }: { count?: number; variant?: "default" | "activity"; label?: string }) {
  return (
    <div className={`loading-skeleton-list loading-skeleton-${variant}`} role="status">
      <p className="loading-skeleton-label">{label}</p>
      {Array.from({ length: count }, (_, index) => (
        <div className="loading-skeleton-card" key={index} aria-hidden="true">
          <span className="loading-skeleton-avatar" />
          <div className="loading-skeleton-lines">
            <span /><span /><span />
          </div>
          {variant === "activity" && <div className="loading-skeleton-metrics" aria-hidden="true"><span/><span/><span/></div>}
        </div>
      ))}
    </div>
  );
}
