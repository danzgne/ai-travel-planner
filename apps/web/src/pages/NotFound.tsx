import { Link } from "react-router";
import { Postmark } from "../components/Postal.tsx";

interface Props {
  title?: string;
  message?: string;
  /** What the empty stamp slot says. */
  stamp?: string;
  backTo?: string;
  backLabel?: string;
}

export function NotFound({
  title = "Không tìm thấy trang",
  message = "Có thể đường dẫn bị gõ sai, hoặc trang đã được chuyển đi.",
  stamp = "Thiếu tem",
  backTo = "/",
  backLabel = "← Quay lại tìm địa điểm",
}: Props) {
  return (
    <section className="not-found">
      <title>{`${title} · AI Travel Planner`}</title>
      <div className="write-postage" aria-hidden="true">
        <Postmark />
        <span className="stamp-slot">{stamp}</span>
      </div>
      <h1>{title}</h1>
      <p className="muted">{message}</p>
      <Link to={backTo} className="btn-primary btn-link-block">
        {backLabel}
      </Link>
    </section>
  );
}
