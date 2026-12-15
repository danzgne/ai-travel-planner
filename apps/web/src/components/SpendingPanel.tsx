import { formatVnd } from "../labels.ts";
import type { Spending } from "../types.ts";

// Shows the API's `spending` as it is. Nothing is added up here.
export function SpendingPanel({
  spending,
  name,
  grouped,
}: {
  spending: Spending;
  name: (id: string) => string;
  grouped: boolean; // a group trip: each limit is the lowest cap in the group
}) {
  const overTotal = spending.totalVnd > spending.budgetVnd;
  return (
    <div className="panel spending">
      <h2>Chi tiêu</h2>
      <ul className="spend-list">
        {spending.members.map((m) => {
          const over = m.limitVnd !== null && m.spentVnd > m.limitVnd;
          return (
            <li key={m.userId} data-over={over || undefined}>
              <span>{name(m.userId)}</span>
              <span>
                <strong>{formatVnd(m.spentVnd)}</strong>
                {m.limitVnd === null ? (
                  <span className="muted"> · chưa đặt mức trần</span>
                ) : (
                  <>
                    {" "}
                    / {formatVnd(m.limitVnd)}
                    {grouped && (
                      <span className="muted small"> mức trần áp dụng (thấp nhất nhóm)</span>
                    )}
                  </>
                )}
                {over && <span className="spend-flag"> vượt mức trần</span>}
              </span>
            </li>
          );
        })}
        <li className="spend-total" data-over={overTotal || undefined}>
          <span>Tổng</span>
          <span>
            <strong>{formatVnd(spending.totalVnd)}</strong> / {formatVnd(spending.budgetVnd)}
            {overTotal && <span className="spend-flag"> vượt ngân sách</span>}
          </span>
        </li>
      </ul>
    </div>
  );
}
