"use client";

export default function LoadingSkeleton({ count = 3, variant = "default" }: { count?: number; variant?: "default" | "activity" }) {
  return (
    <div className={`loading-skeleton-list loading-skeleton-${variant}`} role="status" aria-label="Načítám obsah">
      {Array.from({ length: count }, (_, index) => (
        <div className="loading-skeleton-card" key={index}>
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
