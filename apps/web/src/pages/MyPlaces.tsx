import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageOf } from "../api.ts";
import { Postmark, StampArt } from "../components/Postal.tsx";
import { ReportList } from "../components/ReportList.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { useToast } from "../components/Toast.tsx";
import { VisitMap } from "../components/VisitMap.tsx";
import { categoryLabel, formatDateTime } from "../labels.ts";
import { placeName, usePlaces, type PlaceSummary } from "../places.ts";
import type { MyPlaces as Mine, StopReport } from "../types.ts";
import { useApi } from "../useApi.ts";

const TABS = { want: "Muốn đi", visited: "Đã đến", reports: "Báo cáo" } as const;

export function MyPlaces() {
  const [params] = useSearchParams();
  const tab = params.get("tab") ?? "want";
  return (
    <section className="postal-page">
      <title>Của tôi · AI Travel Planner</title>
      <h1>Của tôi</h1>
      <Tabs tabs={TABS} current={tab} />
      {tab === "reports" ? <Reports /> : <Places visited={tab === "visited"} />}
    </section>
  );
}

/** A place as a stamp in the album; a postmark on it (the children) means the user has been there. */
function PlaceStamp({
  id,
  byId,
  children,
}: {
  id: string;
  byId: Map<string, PlaceSummary>;
  children?: ReactNode;
}) {
  return (
    <Link to={`/places/${id}`} className="album-stamp">
      <span className="stamp">
        <StampArt place={byId.get(id)} width={480} />
        <strong>{placeName(byId, id)}</strong>
      </span>
      {children}
    </Link>
  );
}

function EmptyAlbum({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="album-empty">
      <div className="album-slots" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="stamp-slot" />
        ))}
      </div>
      <EmptyState title={title}>{children}</EmptyState>
    </div>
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
        <EmptyAlbum title="Bạn chưa check-in ở đâu">
          <p>
            Mở trang <Link to="/">một địa điểm</Link> và bấm Check-in tại đây để đóng dấu con tem
            đầu tiên.
          </p>
        </EmptyAlbum>
      );
    const pins = data.visits.flatMap((v) => {
      const place = byId.get(v.placeId);
      return place ? [{ ...place, visits: v.count }] : [];
    });
    return (
      <>
        <VisitMap pins={pins} />
        <ul className="album">
          {data.visits.map((v) => (
            <li key={v.placeId}>
              <PlaceStamp id={v.placeId} byId={byId}>
                <Postmark date={new Date(v.lastAt)} />
              </PlaceStamp>
              <p className="muted small">
                {v.count} lần, gần nhất {formatDateTime(v.lastAt)}
              </p>
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (data.wantToGo.length === 0)
    return (
      <EmptyAlbum title="Danh sách muốn đi đang trống">
        <p>
          <Link to="/">Tìm một địa điểm</Link> rồi bấm Muốn đi để dán con tem đầu tiên.
        </p>
      </EmptyAlbum>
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
    <ul className="album">
      {data.wantToGo.map((id) => {
        const place = byId.get(id);
        return (
          <li key={id}>
            <PlaceStamp id={id} byId={byId} />
            {place && (
              <p className="muted small">
                {categoryLabel(place.category)} · {place.district}
              </p>
            )}
            <p className="album-actions">
              <Link to={`/trips/new?start=${id}`}>Lập lịch từ đây</Link>
              <button
                type="button"
                className="btn-link"
                aria-label={`Bỏ ${placeName(byId, id)} khỏi danh sách muốn đi`}
                onClick={() => void remove(id)}
              >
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
