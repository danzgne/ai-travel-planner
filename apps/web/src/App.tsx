import { Link, Route, Routes, useNavigate } from "react-router";
import { RequireUser } from "./components/RequireUser.tsx";
import { signOut, useUser } from "./auth.ts";
import { AcceptInvite } from "./pages/AcceptInvite.tsx";
import { GroupDetail } from "./pages/GroupDetail.tsx";
import { NewTrip } from "./pages/NewTrip.tsx";
import { PlanRoute } from "./pages/PlanRoute.tsx";
import { Proposal } from "./pages/Proposal.tsx";
import { Groups } from "./pages/Groups.tsx";
import { Profile } from "./pages/Profile.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { PlaceDetail } from "./pages/PlaceDetail.tsx";
import { Search } from "./pages/Search.tsx";

export function App() {
  const user = useUser();
  const navigate = useNavigate();
  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="wordmark">
            AI Travel Planner <span>· Sài Gòn</span>
          </Link>
          <nav aria-label="Điều hướng chính">
            <Link to="/" className="nav-search">
              Tìm địa điểm
            </Link>
            {user ? (
              <>
                <Link to="/trips/new">Lập lịch trình</Link>
                <Link to="/groups">Nhóm</Link>
                <Link to="/profile">Hồ sơ</Link>
                <span className="nav-name">{user.displayName}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigate("/", { replace: true });
                    void signOut();
                  }}
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <Link to="/sign-in">Đăng nhập</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Search />} />
          <Route path="/places/:placeId" element={<PlaceDetail />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route
            path="/profile"
            element={
              <RequireUser>
                <Profile />
              </RequireUser>
            }
          />
          <Route
            path="/groups"
            element={
              <RequireUser>
                <Groups />
              </RequireUser>
            }
          />
          <Route
            path="/groups/:groupId"
            element={
              <RequireUser>
                <GroupDetail />
              </RequireUser>
            }
          />
          <Route
            path="/trips/new"
            element={
              <RequireUser>
                <NewTrip />
              </RequireUser>
            }
          />
          <Route
            path="/proposals/:proposalId"
            element={
              <RequireUser>
                <Proposal />
              </RequireUser>
            }
          />
          <Route
            path="/plans/:planId"
            element={
              <RequireUser>
                <PlanRoute />
              </RequireUser>
            }
          />
          <Route
            path="/invites/:token"
            element={
              <RequireUser>
                <AcceptInvite />
              </RequireUser>
            }
          />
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
