import { memo } from "react";

/** Половина ширини борту на висоті t: 0 ніс угорі, 1 корма внизу. */
const beam = (t: number) => (t < 0.55 ? Math.sin(((t / 0.55) * Math.PI) / 2) ** 0.72 : 1 - 0.32 * ((t - 0.55) / 0.45) ** 2);

/** Силует човна з позначеним відсіком. Відсік 0 біля корми. `fill` показує, скільки кожен уже обшито. */
export const Hull = memo(function Hull({ of, on = null, fill, className = "tc-hull" }: { of: number; on?: number | null; fill?: readonly number[]; className?: string }) {
  const n = Math.max(1, Math.min(12, of));
  const x = (t: number, s: number) => (10 + s * 9 * beam(t)).toFixed(1);
  const y = (t: number) => (1 + t * 32).toFixed(1);
  const g = 0.012;
  return (
    <svg className={className} viewBox="0 0 20 34" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const a = 1 - (i + 1) / n;
        const b = 1 - i / n;
        const m = (a + b) / 2;
        return (
          <path key={i} data-on={i === on || undefined} style={fill ? { ["--f" as string]: fill[i] ?? 0 } : undefined}
            d={`M${x(a + g, -1)} ${y(a + g)}L${x(a + g, 1)} ${y(a + g)}L${x(m, 1)} ${y(m)}L${x(b - g, 1)} ${y(b - g)}L${x(b - g, -1)} ${y(b - g)}L${x(m, -1)} ${y(m)}Z`} />
        );
      })}
    </svg>
  );
});
