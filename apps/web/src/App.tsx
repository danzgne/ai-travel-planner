import { Link, Route, Routes } from "react-router";
import { PlaceDetail } from "./pages/PlaceDetail.tsx";
import { Search } from "./pages/Search.tsx";

export function App() {
  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="wordmark">
            AI Travel Planner <span>· Sài Gòn</span>
          </Link>
          <nav aria-label="Điều hướng chính">
            <Link to="/">Tìm địa điểm</Link>
          </nav>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Search />} />
          <Route path="/places/:placeId" element={<PlaceDetail />} />
          <Route
            path="*"
            element={
              <div className="status">
                <h1>Không tìm thấy trang</h1>
                <Link to="/">← Quay lại tìm địa điểm</Link>
              </div>
            }
          />
        </Routes>
      </main>
      <footer className="site-footer">
        <p>
          Bản đồ và tuyến đường ©{" "}
          <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (ODbL),
          định tuyến bởi <a href="https://project-osrm.org/">OSRM</a>. Ảnh từ{" "}
          <a href="https://commons.wikimedia.org/">Wikimedia Commons</a>, ghi nguồn ở từng địa điểm.
          Thời tiết từ <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).
        </p>
      </footer>
    </>
  );
}
