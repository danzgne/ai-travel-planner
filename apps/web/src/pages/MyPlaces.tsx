import { Link, useSearchParams } from "react-router";
import { api, messageOf } from "../api.ts";
import { ReportList } from "../components/ReportList.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { useToast } from "../components/Toast.tsx";
import { VisitMap } from "../components/VisitMap.tsx";
import { categoryLabel } from "../labels.ts";
import { placeName, usePlaces } from "../places.ts";
import type { MyPlaces as Mine, StopReport } from "../types.ts";
import { useApi } from "../useApi.ts";

const TABS = { want: "Muốn đi", visited: "Đã đến", reports: "Báo cáo" } as const;

export function MyPlaces() {
  const [params] = useSearchParams();
  const tab = params.get("tab") ?? "want";
  return (
    <section>
      <title>Của tôi · AI Travel Planner</title>
      <h1>Của tôi</h1>
      <Tabs tabs={TABS} current={tab} />
      {tab === "reports" ? <Reports /> : <Places visited={tab === "visited"} />}
    </section>
  );
}

function Places({ visited }: { visited: boolean }) {
  const toast = useToast();
  const { data, error, reload } = useApi<Mine>("/me/places");
  const { byId } = usePlaces();
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;

  if (visited) {
    if (data.visits.length === 0)
      return (
        <EmptyState title="Bạn chưa check-in ở đâu">
          <p>Mở trang một địa điểm và bấm Check-in tại đây.</p>
        </EmptyState>
      );
    const pins = data.visits.flatMap((v) => {
      const place = byId.get(v.placeId);
      return place ? [{ ...place, visits: v.count }] : [];
    });
    return (
      <>
        <VisitMap pins={pins} />
        <ul className="cards">
          {data.visits.map((v) => (
            <li key={v.placeId} className="panel card">
              <Link to={`/places/${v.placeId}`}>{placeName(byId, v.placeId)}</Link>
              <p className="muted small">
                {v.count} lần, gần nhất {new Date(v.lastAt).toLocaleString("vi-VN")}
              </p>
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (data.wantToGo.length === 0)
    return (
      <EmptyState title="Danh sách muốn đi đang trống">
        <p>
          <Link to="/">Tìm một địa điểm</Link> rồi bấm Muốn đi.
        </p>
      </EmptyState>
    );
  const remove = async (id: string) => {
    try {
      await api(`/me/want-to-go/${id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      toast(messageOf(e));
    }
  };
  return (
    <ul className="cards">
      {data.wantToGo.map((id) => {
        const place = byId.get(id);
        return (
          <li key={id} className="panel card">
            <Link to={`/places/${id}`}>{placeName(byId, id)}</Link>
            {place && (
              <p className="muted small">
                {categoryLabel(place.category)} · {place.district}
              </p>
            )}
            <p>
              <Link to={`/trips/new?start=${id}`} className="small">
                Lập lịch xuất phát từ đây
              </Link>
              <button type="button" className="btn-link" onClick={() => void remove(id)}>
                Bỏ
              </button>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function Reports() {
  const { data, error, reload } = useApi<{ reports: StopReport[] }>("/reports");
  const { byId } = usePlaces();
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.reports.length === 0)
    return (
      <EmptyState title="Chưa có báo cáo nào">
        <p>Trong một lịch trình, bấm Báo điểm dừng có vấn đề ở điểm dừng đó.</p>
      </EmptyState>
    );
  return <ReportList reports={data.reports} byId={byId} />;
}
