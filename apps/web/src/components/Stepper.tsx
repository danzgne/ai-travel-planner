const STEPS = ["Chuyến đi", "Đề xuất", "Lịch trình"];

export function Stepper({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol className="stepper" aria-label="Các bước lập lịch trình">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={i + 1 === step ? "step" : undefined}
          data-done={i + 1 < step || undefined}
        >
          <span className="stepper-n" aria-hidden="true">
            {i + 1}
          </span>
          <span>
            Bước {i + 1} <strong>{label}</strong>
          </span>
        </li>
      ))}
    </ol>
  );
}
