import type { ReactNode } from "react";
import { Link } from "react-router";

export function Loading({ label = "Đang tải…" }: { label?: string }) {
  return (
    <div className="status loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

interface ErrorProps {
  message: string;
  onRetry?: () => void;
  backTo?: string;
  backLabel?: string;
}

export function ErrorState({ message, onRetry, backTo, backLabel }: ErrorProps) {
  return (
    <div className="status state-error" role="alert">
      <p className="status-error">{message}</p>
      {(onRetry || backTo) && (
        <div className="state-actions">
          {onRetry && (
            <button type="button" className="btn-ghost-solid" onClick={onRetry}>
              Thử lại
            </button>
          )}
          {backTo && (
            <Link to={backTo} className="back-link">
              {backLabel ?? "← Quay lại"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="status empty-state">
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}
