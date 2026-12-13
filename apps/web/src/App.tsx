import { Link, Route, Routes } from "react-router";
import { PlaceDetail } from "./pages/PlaceDetail.tsx";
import { Search } from "./pages/Search.tsx";

export function App() {
  return (
    <>
      <header>
        <h1>AI Travel Planner</h1>
        <nav aria-label="Main navigation">
          <Link to="/">Search places</Link>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Search />} />
          <Route path="/places/:placeId" element={<PlaceDetail />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
      <footer>
        <p>
          Map data and routes © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>{" "}
          contributors (ODbL), routing by <a href="https://project-osrm.org/">OSRM</a>. Photos from{" "}
          <a href="https://commons.wikimedia.org/">Wikimedia Commons</a>, credited on each place.
          Weather from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).
        </p>
      </footer>
    </>
  );
}
