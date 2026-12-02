interface Point {
  value: number;
  valid: boolean;
}

export function BandChart({
  label,
  unit,
  points,
  bandMin,
  bandMax,
}: {
  label: string;
  unit: string;
  points: Point[];
  bandMin?: number;
  bandMax?: number;
}) {
  const usable = points.filter((point) => point.valid);
  if (usable.length < 2) {
    return <p className="hint">No {label} history yet. The controller stores about one sample a minute.</p>;
  }
  const width = 360;
  const height = 132;
  const gutter = 46;
  const top = 16;
  const innerH = 100;
  const nums = usable.map((point) => point.value);
  let min = Math.min(...nums);
  let max = Math.max(...nums);
  if (bandMin != null) min = Math.min(min, bandMin);
  if (bandMax != null) max = Math.max(max, bandMax);
  if (min === max) {
    min -= 0.2;
    max += 0.2;
  }
  const pad = (max - min) * 0.1;
  min -= pad;
  max += pad;
  const span = max - min;
  const xAt = (index: number) => gutter + (index / Math.max(1, points.length - 1)) * (width - gutter - 8);
  const yAt = (value: number) => top + ((max - value) / span) * innerH;
  const line = points
    .map((point, index) => (point.valid ? `${xAt(index).toFixed(1)},${yAt(point.value).toFixed(1)}` : null))
    .filter((pair): pair is string => pair != null)
    .join(" ");
  const band =
    bandMin != null && bandMax != null
      ? { y: yAt(bandMax), height: Math.max(0, yAt(bandMin) - yAt(bandMax)) }
      : null;
  return (
    <figure className="chart">
      <figcaption>
        {label} <span className="hint">{unit}</span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label} history`}>
        {band ? <rect x={gutter} y={band.y} width={width - gutter - 8} height={band.height} className="chart-band" /> : null}
        <polyline points={line} className="chart-line" />
        <text x="0" y="14" className="chart-label">
          {max.toFixed(1)}
        </text>
        <text x="0" y={top + innerH} className="chart-label">
          {min.toFixed(1)}
        </text>
      </svg>
    </figure>
  );
}
