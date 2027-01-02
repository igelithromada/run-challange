import type { ComponentPropsWithRef, ReactNode } from "react";

export default function RecordCard({ className = "", ...props }: ComponentPropsWithRef<"article">) {
  return <article {...props} className={`tile list-tile activity-card activity-card-modern ${className}`.trim()}/>;
}

export function RecordMetrics({ children, layout = "row", className, ruled = false }: {
  children: ReactNode;
  layout?: "row" | "summary";
  className?: string;
  ruled?: boolean;
}) {
  const baseClass = className ?? (layout === "row" ? "activity-metrics" : "app-metric-grid");
  return <div data-metric-layout={layout} className={`${baseClass}${ruled ? " metric-group-ruled" : ""}`}>{children}</div>;
}
