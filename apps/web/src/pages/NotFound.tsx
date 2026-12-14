import { Link } from "react-router";

interface Props {
  title?: string;
  message?: string;
  backTo?: string;
  backLabel?: string;
}

export function NotFound({
  title = "Không tìm thấy trang",
  message,
  backTo = "/",
  backLabel = "← Quay lại tìm địa điểm",
}: Props) {
  return (
    <section className="status not-found">
      <title>{`${title} · AI Travel Planner`}</title>
      <h1>{title}</h1>
      {message && <p className="muted">{message}</p>}
      <Link to={backTo} className="back-link">
        {backLabel}
      </Link>
    </section>
  );
}
