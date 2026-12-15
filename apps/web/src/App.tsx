import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { useConfirm } from "./components/ConfirmDialog.tsx";
import { RequireUser } from "./components/RequireUser.tsx";
import { ScrollToTop } from "./components/ScrollToTop.tsx";
import { useToast } from "./components/Toast.tsx";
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
import { NotFound } from "./pages/NotFound.tsx";
import { RunLogPage } from "./pages/RunLog.tsx";

export function App() {
  const user = useUser();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const askConfirm = useConfirm();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  // A page change closes the menu on phones.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Esc closes the open menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  async function onSignOut() {
    const ok = await askConfirm({
      title: "Đăng xuất khỏi tài khoản này?",
      confirmLabel: "Đăng xuất",
      danger: true,
    });
    if (!ok) return;
    setMenuOpen(false);
    void navigate("/", { replace: true });
    await signOut();
    toast("Đã đăng xuất");
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Bỏ qua đến nội dung chính
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="wordmark">
            AI Travel Planner <span>· Sài Gòn</span>
          </Link>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="site-nav"
            aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="menu-icon" aria-hidden="true" />
          </button>
          <nav
            id="site-nav"
            className="site-nav"
            aria-label="Điều hướng chính"
            data-open={menuOpen || undefined}
            onClick={(e) => {
              // A link to the current page does not change the path, so any link click closes the menu.
              if ((e.target as Element).closest("a")) setMenuOpen(false);
            }}
          >
            <NavLink to="/" end>
              Tìm địa điểm
            </NavLink>
            {user ? (
              <>
                <NavLink to="/trips/new">Lập lịch trình</NavLink>
                <NavLink to="/groups">Nhóm</NavLink>
                <NavLink to="/profile">Hồ sơ</NavLink>
                <span className="nav-name">{user.displayName}</span>
                <button type="button" onClick={() => void onSignOut()}>
                  Đăng xuất
                </button>
              </>
            ) : (
              <NavLink to="/sign-in">Đăng nhập</NavLink>
            )}
          </nav>
        </div>
      </header>
      <ScrollToTop />
      <main id="main" tabIndex={-1} className="page">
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
            path="/runs/:runId"
            element={
              <RequireUser>
                <RunLogPage />
              </RequireUser>
            }
          />
          <Route path="*" element={<NotFound />} />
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
