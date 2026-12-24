import { Link } from "react-router";

interface Props {
  tabs: Readonly<Record<string, string>>;
  current: string;
}

export function Tabs({ tabs, current }: Props) {
  return (
    <nav className="tabs tab-links" aria-label="Mục trong trang">
      {Object.entries(tabs).map(([key, label]) => (
        <Link
          key={key}
          to={`?tab=${key}`}
          replace
          aria-current={key === current ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
