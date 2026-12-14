import { useEffect } from "react";
import { useLocation } from "react-router";

// Scrolls to the top when the page changes. A query-only change (filters, paging) keeps the reader's place.
export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
