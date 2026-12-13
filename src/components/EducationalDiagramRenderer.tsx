import React, { useId, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  GitBranch,
  Info,
  Layers,
  LayoutGrid,
  LineChart,
  RotateCcw,
  Table2,
} from 'lucide-react';
import type { DiagramEdge, DiagramNode, EducationalDiagramSpec } from '../types/brainstine';

interface EducationalDiagramRendererProps {
  spec: EducationalDiagramSpec;
  compact?: boolean;
}

function wrapSvgLines(text: string, maxCharsPerLine: number, maxLines = 3): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  const usedWordsCount = lines.join(' ').split(/\s+/).filter(Boolean).length + (current ? 1 : 0);
  if (current) {
    if (lines.length < maxLines) {
      const remaining = words.slice(usedWordsCount);
      const tail = remaining.length > 0 ? `${current} ${remaining.join(' ')}` : current;
      lines.push(
        tail.length > maxCharsPerLine + 2
          ? `${tail.slice(0, maxCharsPerLine - 1).trimEnd()}…`
          : tail
      );
    }
  }
  return lines.slice(0, maxLines);
}

function getToneClasses(tone?: DiagramNode['tone']) {
  switch (tone) {
    case 'primary':
      return {
        box: 'fill-[#EFF6FF] stroke-[#1D4ED8] dark:fill-[#132A5C] dark:stroke-[#38BDF8]',
        title: 'fill-[#0F1E3D] dark:fill-white',
        sub: 'fill-[#1E40AF] dark:fill-sky-200',
        badge: 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/60 dark:text-sky-300',
      };
    case 'accent':
      return {
        box: 'fill-[#ECFEFF] stroke-[#0284C7] dark:fill-[#0F2942] dark:stroke-[#38BDF8]',
        title: 'fill-[#0F172A] dark:fill-white',
        sub: 'fill-[#0369A1] dark:fill-cyan-200',
        badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
      };
    case 'success':
      return {
        box: 'fill-[#ECFDF5] stroke-[#059669] dark:fill-[#063226] dark:stroke-[#34D399]',
        title: 'fill-[#064E3B] dark:fill-emerald-50',
        sub: 'fill-[#047857] dark:fill-emerald-200',
        badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      };
    case 'warning':
      return {
        box: 'fill-[#FFFBEB] stroke-[#D97706] dark:fill-[#3B2608] dark:stroke-[#FBBF24]',
        title: 'fill-[#78350F] dark:fill-amber-50',
        sub: 'fill-[#B45309] dark:fill-amber-200',
        badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
      };
    default:
      return {
        box: 'fill-white stroke-slate-300 dark:fill-slate-800/90 dark:stroke-slate-600',
        title: 'fill-slate-900 dark:fill-slate-100',
        sub: 'fill-slate-500 dark:fill-slate-300',
        badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
  }
}

export const EducationalDiagramRenderer = React.memo(function EducationalDiagramRenderer({
  spec,
  compact = false,
}: EducationalDiagramRendererProps) {
  const markerId = useId().replace(/:/g, '');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const nodes = useMemo(() => spec.nodes ?? [], [spec.nodes]);
  const edges = useMemo(() => spec.edges ?? [], [spec.edges]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const TypeIcon =
    spec.type === 'cartesian_plot' || spec.type === 'candlestick_chart'
      ? LineChart
      : spec.type === 'data_chart'
        ? BarChart3
        : spec.type === 'timeline'
          ? Clock
          : spec.type === 'infographic'
            ? LayoutGrid
            : spec.type === 'comparison_matrix'
              ? Table2
              : spec.type === 'scientific_system'
                ? Layers
                : GitBranch;

  const typeLabel =
    spec.type === 'process_flow'
      ? spec.flowMode === 'cycle'
        ? 'Feedback & Cycle Diagram'
        : spec.flowMode === 'branching'
          ? 'Decision & Pathway Flowchart'
          : 'Process Flowchart'
      : spec.type === 'concept_map'
        ? 'Concept Map'
        : spec.type === 'comparison_matrix'
          ? 'Comparison Visual'
          : spec.type === 'cartesian_plot'
            ? 'Quantitative Plot'
            : spec.type === 'data_chart'
              ? spec.chartSpec?.chartKind === 'proportion'
                ? 'Proportional Breakdown Chart'
                : spec.chartSpec?.chartKind === 'trend'
                  ? 'Quantitative Trend Chart'
                  : 'Quantitative Bar Chart'
              : spec.type === 'timeline'
                ? 'Chronological Timeline'
                : spec.type === 'infographic'
                  ? 'Visual Study Infographic'
                  : spec.type === 'candlestick_chart'
                    ? 'Price Action & OHLC Chart'
                    : 'Labeled System Diagram';

  const renderProcessOrConceptSvg = () => {
    if (nodes.length === 0) return null;

    const isProcess = spec.type === 'process_flow';
    const boxW = 166;
    const boxH = 74;

    // Position calculation
    const positions = new Map<string, { x: number; y: number }>();
    let svgW = 720;
    let svgH = 260;

    if (isProcess) {
      const cols = Math.min(3, Math.max(1, nodes.length));
      const rows = Math.ceil(nodes.length / cols);
      const gapX = 54;
      const gapY = 48;
      const padX = 28;
      const padY = 26;
      svgW = padX * 2 + cols * boxW + Math.max(0, cols - 1) * gapX;
      svgH = padY * 2 + rows * boxH + Math.max(0, rows - 1) * gapY;

      nodes.forEach((node, idx) => {
        const row = Math.floor(idx / cols);
        const colRaw = idx % cols;
        // Snaking left-to-right then right-to-left keeps multi-row flow continuous
        const col = row % 2 === 1 ? cols - 1 - colRaw : colRaw;
        positions.set(node.id, {
          x: padX + col * (boxW + gapX),
          y: padY + row * (boxH + gapY),
        });
      });
    } else {
      // Concept map / hierarchy: root node at top center, remaining in clean balanced grid below
      const root = nodes[0];
      const children = nodes.slice(1);
      const cols = Math.min(3, Math.max(1, children.length));
      const childRows = Math.ceil(children.length / cols);
      const gapX = 36;
      const gapY = 58;
      const padX = 28;
      const padY = 24;
      svgW = Math.max(460, padX * 2 + cols * boxW + Math.max(0, cols - 1) * gapX);
      svgH = padY * 2 + (1 + childRows) * boxH + childRows * gapY;

      positions.set(root.id, {
        x: svgW / 2 - boxW / 2,
        y: padY,
      });

      children.forEach((node, idx) => {
        const row = Math.floor(idx / cols);
        const itemsInRow =
          row === childRows - 1 && children.length % cols !== 0 ? children.length % cols : cols;
        const col = idx % cols;
        const rowWidth = itemsInRow * boxW + (itemsInRow - 1) * gapX;
        const startX = (svgW - rowWidth) / 2;
        positions.set(node.id, {
          x: startX + col * (boxW + gapX),
          y: padY + (row + 1) * (boxH + gapY),
        });
      });
    }

    const effectiveEdges: DiagramEdge[] =
      edges.length > 0
        ? edges
        : isProcess
          ? nodes.slice(0, -1).map((n, idx) => ({ from: n.id, to: nodes[idx + 1].id }))
          : nodes.slice(1).map((n) => ({ from: nodes[0].id, to: n.id }));

    return (
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={spec.title}
      >
        <defs>
          <marker
            id={`arrow-${markerId}`}
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" className="fill-[#1D4ED8] dark:fill-[#38BDF8]" />
          </marker>
        </defs>

        {effectiveEdges.map((edge, idx) => {
          const fromPos = positions.get(edge.from);
          const toPos = positions.get(edge.to);
          if (!fromPos || !toPos) return null;

          const isCycleBackEdge =
            isProcess &&
            spec.flowMode === 'cycle' &&
            nodes.length >= 3 &&
            edge.from === nodes[nodes.length - 1].id &&
            edge.to === nodes[0].id;

          if (isCycleBackEdge) {
            const sx = fromPos.x + boxW / 2;
            const sy = fromPos.y + boxH + 2;
            const ex = toPos.x + boxW / 2;
            const ey = toPos.y + boxH + 6;
            const curveDepth = Math.max(sy, ey) + 26;
            const pathD = `M ${sx} ${sy} C ${sx} ${curveDepth}, ${ex} ${curveDepth}, ${ex} ${ey}`;
            const labelX = (sx + ex) / 2;
            const labelY = curveDepth - 6;
            return (
              <g key={`edge-${idx}`}>
                <path
                  d={pathD}
                  fill="none"
                  strokeWidth="1.8"
                  strokeDasharray="5 4"
                  className="stroke-emerald-600/80 dark:stroke-emerald-400/80"
                  markerEnd={`url(#arrow-${markerId})`}
                />
                {edge.label && (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x={-44}
                      y={-9}
                      width={88}
                      height={18}
                      rx={5}
                      className="fill-emerald-50 stroke-emerald-200 dark:fill-emerald-950/90 dark:stroke-emerald-700"
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="fill-emerald-700 text-[9px] font-semibold dark:fill-emerald-300"
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          }

          const x1 = fromPos.x + boxW / 2;
          const y1 = fromPos.y + boxH / 2;
          const x2 = toPos.x + boxW / 2;
          const y2 = toPos.y + boxH / 2;

          // Trim endpoints to box border
          const dx = x2 - x1;
          const dy = y2 - y1;
          const absDx = Math.abs(dx) || 0.001;
          const absDy = Math.abs(dy) || 0.001;
          const scaleStart = Math.min((boxW / 2 + 4) / absDx, (boxH / 2 + 4) / absDy);
          const scaleEnd = Math.min((boxW / 2 + 8) / absDx, (boxH / 2 + 8) / absDy);

          const sx = x1 + dx * scaleStart;
          const sy = y1 + dy * scaleStart;
          const ex = x2 - dx * scaleEnd;
          const ey = y2 - dy * scaleEnd;

          const midX = (sx + ex) / 2;
          const midY = (sy + ey) / 2;

          return (
            <g key={`edge-${idx}`}>
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                strokeWidth="1.8"
                className="stroke-[#1D4ED8]/70 dark:stroke-[#38BDF8]/70"
                markerEnd={`url(#arrow-${markerId})`}
              />
              {edge.label && (
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x={-Math.min(58, edge.label.length * 3.4 + 10)}
                    y={-10}
                    width={Math.min(116, edge.label.length * 6.8 + 20)}
                    height={19}
                    rx={6}
                    className="fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-700"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-slate-600 text-[9.5px] font-medium dark:fill-slate-300"
                  >
                    {edge.label.length > 18 ? `${edge.label.slice(0, 17)}…` : edge.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {nodes.map((node, idx) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const tone = getToneClasses(node.tone ?? (idx === 0 ? 'primary' : 'neutral'));
          const titleLines = wrapSvgLines(node.label, 20, 2);
          const subLines = node.sublabel ? wrapSvgLines(node.sublabel, 24, 1) : [];
          const isSelected = selectedNodeId === node.id;

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              role="button"
              tabIndex={0}
              aria-label={node.detail || node.sublabel ? `${node.label}: inspect note` : node.label}
              aria-pressed={isSelected}
              onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedNodeId(isSelected ? null : node.id);
                }
              }}
              className="cursor-pointer transition-opacity hover:opacity-90 focus:outline-none focus-visible:opacity-90"
            >
              <rect
                width={boxW}
                height={boxH}
                rx={12}
                strokeWidth={isSelected ? 2.4 : 1.5}
                className={tone.box}
              />
              {isProcess && (
                <text
                  x={10}
                  y={16}
                  className="fill-[#1D4ED8] font-mono text-[9.5px] font-semibold dark:fill-sky-300"
                >
                  {String(idx + 1).padStart(2, '0')}
                </text>
              )}
              <text
                x={boxW / 2}
                y={subLines.length > 0 ? 27 : 33}
                textAnchor="middle"
                className={`${tone.title} text-[12px] font-semibold`}
              >
                {titleLines.map((line, lineIdx) => (
                  <tspan key={lineIdx} x={boxW / 2} dy={lineIdx === 0 ? 0 : 14}>
                    {line}
                  </tspan>
                ))}
              </text>
              {subLines.length > 0 && (
                <text
                  x={boxW / 2}
                  y={boxH - 12}
                  textAnchor="middle"
                  className={`${tone.sub} text-[10px] font-medium`}
                >
                  {subLines[0]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  const renderScientificSystemSvg = () => {
    if (nodes.length === 0) return null;
    const svgW = 700;
    const svgH = 380;
    const boxW = 148;
    const boxH = 58;

    const coords = new Map<string, { cx: number; cy: number }>();
    nodes.forEach((node, idx) => {
      if (typeof node.x === 'number' && typeof node.y === 'number') {
        const clampedX = Math.max(14, Math.min(86, node.x));
        const clampedY = Math.max(14, Math.min(86, node.y));
        coords.set(node.id, {
          cx: (clampedX / 100) * svgW,
          cy: (clampedY / 100) * svgH,
        });
      } else {
        const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
        const rx = svgW * 0.34;
        const ry = svgH * 0.33;
        coords.set(node.id, {
          cx: svgW / 2 + Math.cos(angle) * rx,
          cy: svgH / 2 + Math.sin(angle) * ry,
        });
      }
    });

    return (
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={spec.title}
      >
        <defs>
          <pattern id={`grid-${markerId}`} width="32" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M 32 0 L 0 0 0 32"
              fill="none"
              className="stroke-slate-200/60 dark:stroke-slate-800/70"
              strokeWidth="1"
            />
          </pattern>
          <marker
            id={`sys-arrow-${markerId}`}
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" className="fill-[#0284C7] dark:fill-[#38BDF8]" />
          </marker>
        </defs>

        <rect width={svgW} height={svgH} rx={12} fill={`url(#grid-${markerId})`} />

        {edges.map((edge, idx) => {
          const a = coords.get(edge.from);
          const b = coords.get(edge.to);
          if (!a || !b) return null;
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const dist = Math.hypot(dx, dy) || 1;
          const sx = a.cx + (dx / dist) * 32;
          const sy = a.cy + (dy / dist) * 24;
          const ex = b.cx - (dx / dist) * 44;
          const ey = b.cy - (dy / dist) * 30;
          const mx = (sx + ex) / 2;
          const my = (sy + ey) / 2;

          return (
            <g key={`sys-edge-${idx}`}>
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                strokeWidth="1.8"
                strokeDasharray={edge.bidirectional ? '4 3' : undefined}
                className="stroke-[#0284C7]/75 dark:stroke-[#38BDF8]/80"
                markerEnd={`url(#sys-arrow-${markerId})`}
              />
              {edge.label && (
                <text
                  x={mx}
                  y={my - 6}
                  textAnchor="middle"
                  className="fill-slate-600 text-[9.5px] font-medium dark:fill-slate-300"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {nodes.map((node, idx) => {
          const pt = coords.get(node.id);
          if (!pt) return null;
          const tone = getToneClasses(node.tone ?? (idx === 0 ? 'primary' : 'accent'));
          const titleLines = wrapSvgLines(node.label, 18, 2);
          const subLines = node.sublabel ? wrapSvgLines(node.sublabel, 20, 1) : [];
          const isSelected = selectedNodeId === node.id;

          return (
            <g
              key={node.id}
              transform={`translate(${pt.cx - boxW / 2}, ${pt.cy - boxH / 2})`}
              role="button"
              tabIndex={0}
              aria-label={node.detail || node.sublabel ? `${node.label}: inspect note` : node.label}
              aria-pressed={isSelected}
              onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedNodeId(isSelected ? null : node.id);
                }
              }}
              className="cursor-pointer focus:outline-none focus-visible:opacity-90"
            >
              <rect
                width={boxW}
                height={boxH}
                rx={10}
                strokeWidth={isSelected ? 2.4 : 1.5}
                className={tone.box}
              />
              <text
                x={boxW / 2}
                y={subLines.length > 0 ? 22 : 26}
                textAnchor="middle"
                className={`${tone.title} text-[11.5px] font-semibold`}
              >
                {titleLines.map((line, lIdx) => (
                  <tspan key={lIdx} x={boxW / 2} dy={lIdx === 0 ? 0 : 13}>
                    {line}
                  </tspan>
                ))}
              </text>
              {subLines.length > 0 && (
                <text
                  x={boxW / 2}
                  y={boxH - 10}
                  textAnchor="middle"
                  className={`${tone.sub} text-[9.5px] font-medium`}
                >
                  {subLines[0]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  const renderCartesianPlotSvg = () => {
    const series = (spec.series ?? []).map((s) => ({
      ...s,
      points: (s.points ?? []).filter(
        (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
      ),
    }));
    const allPts = series.flatMap((s) => s.points);
    if (allPts.length === 0) return null;

    const svgW = 680;
    const svgH = 310;
    const padL = 62;
    const padR = 28;
    const padT = 26;
    const padB = 48;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const xs = allPts.map((p) => p.x);
    const ys = allPts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    if (minX === maxX) {
      minX -= 1;
      maxX += 1;
    }
    if (minY === maxY) {
      minY -= 1;
      maxY += 1;
    }
    const xPad = (maxX - minX) * 0.08;
    const yPad = (maxY - minY) * 0.12;
    minX -= xPad;
    maxX += xPad;
    minY -= yPad;
    maxY += yPad;

    const mapX = (x: number) => padL + ((x - minX) / (maxX - minX)) * plotW;
    const mapY = (y: number) => padT + plotH - ((y - minY) / (maxY - minY)) * plotH;

    const strokeColor = (c?: string) =>
      c === 'emerald'
        ? '#10B981'
        : c === 'amber'
          ? '#F59E0B'
          : c === 'cyan'
            ? '#0284C7'
            : '#1D4ED8';

    const ticks = [0, 0.25, 0.5, 0.75, 1];

    return (
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={spec.title}
      >
        {ticks.map((t, idx) => {
          const yPos = padT + plotH * (1 - t);
          const xPos = padL + plotW * t;
          const yVal = minY + (maxY - minY) * t;
          const xVal = minX + (maxX - minX) * t;
          return (
            <g key={`tick-${idx}`}>
              <line
                x1={padL}
                y1={yPos}
                x2={padL + plotW}
                y2={yPos}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="1"
              />
              <line
                x1={xPos}
                y1={padT}
                x2={xPos}
                y2={padT + plotH}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={yPos + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400"
              >
                {Number(yVal.toFixed(1))}
              </text>
              <text
                x={xPos}
                y={padT + plotH + 15}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400"
              >
                {Number(xVal.toFixed(1))}
              </text>
            </g>
          );
        })}

        {/* Axes */}
        <line
          x1={padL}
          y1={padT}
          x2={padL}
          y2={padT + plotH}
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="1.5"
        />
        <line
          x1={padL}
          y1={padT + plotH}
          x2={padL + plotW}
          y2={padT + plotH}
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="1.5"
        />

        {spec.xAxisLabel && (
          <text
            x={padL + plotW / 2}
            y={svgH - 8}
            textAnchor="middle"
            className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-300"
          >
            {spec.xAxisLabel}
          </text>
        )}
        {spec.yAxisLabel && (
          <text
            x={16}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 16 ${padT + plotH / 2})`}
            className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-300"
          >
            {spec.yAxisLabel}
          </text>
        )}

        {series.map((s, sIdx) => {
          const color = strokeColor(s.color);
          const pts = (s.points ?? []).map((p) => `${mapX(p.x)},${mapY(p.y)}`).join(' ');
          return (
            <g key={`series-${sIdx}`}>
              <polyline
                fill="none"
                stroke={color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
              {(s.points ?? []).map((p, pIdx) => {
                const cx = mapX(p.x);
                const cy = mapY(p.y);
                return (
                  <g key={`pt-${pIdx}`}>
                    <circle cx={cx} cy={cy} r={3.8} fill={color} className="stroke-white dark:stroke-slate-900" strokeWidth="1.4" />
                    {p.label && (
                      <text
                        x={cx}
                        y={cy - 9}
                        textAnchor="middle"
                        className="fill-slate-700 text-[9.5px] font-medium dark:fill-slate-200"
                      >
                        {p.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {(spec.annotations ?? []).map((ann, idx) => (
          <g key={`ann-${idx}`} transform={`translate(${mapX(ann.x)}, ${mapY(ann.y)})`}>
            <circle r={4.5} className="fill-amber-500" />
            <text
              x={8}
              y={-6}
              className="fill-amber-700 text-[10px] font-semibold dark:fill-amber-300"
            >
              {ann.text}
            </text>
          </g>
        ))}
      </svg>
    );
  };

  const renderComparisonMatrix = () => {
    const columns = spec.columns ?? [];
    const rows = spec.rows ?? [];
    if (columns.length === 0 && rows.length === 0) return null;

    return (
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
        <table className="w-full border-collapse text-left text-xs sm:text-sm academic-selectable">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-100/80 dark:border-slate-700 dark:bg-slate-800/80">
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  className="px-3.5 py-2.5 font-display text-xs font-semibold tracking-wide text-slate-900 dark:text-white"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="bg-white odd:bg-white even:bg-slate-50/70 dark:bg-slate-900/40 dark:even:bg-slate-800/30"
              >
                <td className="px-3.5 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                  {row.label}
                </td>
                {row.cells.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderCandlestickChartSvg = () => {
    const cs = spec.candlestickSpec;
    if (!cs || !cs.candles || cs.candles.length === 0) return null;

    const svgW = 680;
    const svgH = 290;
    const padL = 62;
    const padR = 28;
    const padT = 26;
    const padB = 46;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const lows = cs.candles.map((c) => c.low);
    const highs = cs.candles.map((c) => c.high);
    if (typeof cs.supportLevel === 'number') lows.push(cs.supportLevel);
    if (typeof cs.resistanceLevel === 'number') highs.push(cs.resistanceLevel);

    const rawMin = Math.min(...lows);
    const rawMax = Math.max(...highs);
    const span = Math.max(0.0005, rawMax - rawMin);
    const minP = rawMin - span * 0.14;
    const maxP = rawMax + span * 0.14;

    const mapY = (price: number) =>
      padT + ((maxP - price) / Math.max(0.0001, maxP - minP)) * plotH;

    const count = cs.candles.length;
    const slotW = plotW / count;
    const bodyW = Math.min(34, Math.max(18, slotW * 0.38));

    return (
      <div className="space-y-3">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={spec.title}
        >
          {/* Horizontal price gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
            const y = padT + plotH * (1 - t);
            const price = minP + (maxP - minP) * t;
            return (
              <g key={`cgrid-${idx}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400"
                >
                  {price.toFixed(4)}
                </text>
              </g>
            );
          })}

          {/* Resistance level */}
          {typeof cs.resistanceLevel === 'number' && (
            <g>
              <line
                x1={padL}
                y1={mapY(cs.resistanceLevel)}
                x2={padL + plotW}
                y2={mapY(cs.resistanceLevel)}
                stroke="#D97706"
                strokeWidth="1.6"
                strokeDasharray="6 4"
              />
              <text
                x={padL + plotW - 4}
                y={mapY(cs.resistanceLevel) - 6}
                textAnchor="end"
                className="fill-amber-700 text-[10px] font-semibold dark:fill-amber-300"
              >
                {cs.resistanceLabel || 'Resistance Level'}
              </text>
            </g>
          )}

          {/* Support level */}
          {typeof cs.supportLevel === 'number' && (
            <g>
              <line
                x1={padL}
                y1={mapY(cs.supportLevel)}
                x2={padL + plotW}
                y2={mapY(cs.supportLevel)}
                stroke="#0284C7"
                strokeWidth="1.6"
                strokeDasharray="6 4"
              />
              <text
                x={padL + plotW - 4}
                y={mapY(cs.supportLevel) + 14}
                textAnchor="end"
                className="fill-sky-700 text-[10px] font-semibold dark:fill-sky-300"
              >
                {cs.supportLabel || 'Support Level'}
              </text>
            </g>
          )}

          {/* Axes */}
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + plotH}
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
          />
          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
          />

          {/* Candlesticks */}
          {cs.candles.map((c, idx) => {
            const cx = padL + slotW * (idx + 0.5);
            const yHigh = mapY(c.high);
            const yLow = mapY(c.low);
            const yOpen = mapY(c.open);
            const yClose = mapY(c.close);
            const isDoji = Math.abs(c.close - c.open) < span * 0.04;
            const isBullish = c.close >= c.open;
            const topBody = Math.min(yOpen, yClose);
            const rawBodyH = Math.abs(yClose - yOpen);
            const bodyH = isDoji ? 3 : Math.max(6, rawBodyH);

            const wickColor = isDoji ? '#0284C7' : isBullish ? '#059669' : '#DC2626';
            const bodyFill = isDoji ? '#0284C7' : isBullish ? '#10B981' : '#EF4444';

            return (
              <g key={`candle-${idx}`}>
                {/* Upper & lower shadow (wick) */}
                <line
                  x1={cx}
                  y1={yHigh}
                  x2={cx}
                  y2={yLow}
                  stroke={wickColor}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                {/* Real body */}
                <rect
                  x={cx - bodyW / 2}
                  y={isDoji ? yOpen - 1.5 : topBody}
                  width={bodyW}
                  height={bodyH}
                  rx={3}
                  fill={bodyFill}
                  stroke={wickColor}
                  strokeWidth="1.4"
                />
                {/* X-axis bar label */}
                <text
                  x={cx}
                  y={padT + plotH + 17}
                  textAnchor="middle"
                  className="fill-slate-700 font-mono text-[10.5px] font-semibold dark:fill-slate-200"
                >
                  {c.label}
                </text>
              </g>
            );
          })}

          {cs.timeframeLabel && (
            <text
              x={padL + plotW / 2}
              y={svgH - 7}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-medium dark:fill-slate-400"
            >
              {cs.timeframeLabel}
            </text>
          )}
        </svg>

        {nodes.length > 0 && (
          <div className="flex flex-wrap gap-2 px-1 pb-1">
            {nodes.map((node) => {
              const isSelected = selectedNodeId === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 text-blue-900 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="font-semibold">{node.label}</span>
                  {node.sublabel && (
                    <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      · {node.sublabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderTimeline = () => {
    const events = spec.timelineEvents ?? [];
    if (events.length === 0) return null;

    return (
      <div className="space-y-3 p-1">
        <div className="relative pl-5 sm:pl-6">
          <div
            className="absolute bottom-3 left-2 top-3 w-px bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          <ol className="space-y-2.5">
            {events.map((ev, idx) => {
              const isSelected = selectedNodeId === ev.id;
              return (
                <li key={ev.id} className="relative">
                  <span
                    className={`absolute -left-[19px] top-3 h-2.5 w-2.5 rounded-xs border transition-colors sm:-left-[23px] ${
                      isSelected
                        ? 'border-blue-700 bg-blue-600 dark:border-sky-300 dark:bg-sky-400'
                        : idx === 0
                          ? 'border-blue-600 bg-white dark:border-sky-400 dark:bg-slate-900'
                          : idx === events.length - 1
                            ? 'border-emerald-600 bg-emerald-500 dark:border-emerald-400'
                            : 'border-slate-400 bg-white dark:border-slate-500 dark:bg-slate-900'
                    }`}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(isSelected ? null : ev.id)}
                    aria-pressed={isSelected}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70 dark:border-sky-400 dark:bg-sky-950/45'
                        : 'border-slate-200/90 bg-slate-50/50 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/45 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold tracking-tight text-blue-700 tabular-nums dark:text-sky-300">
                        {ev.dateLabel}
                      </span>
                      {ev.category && (
                        <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                          {ev.category}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-display text-xs font-semibold text-slate-900 dark:text-white">
                      {ev.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-300">
                      {ev.detail}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    );
  };

  const renderDataChartSvg = () => {
    const cs = spec.chartSpec;
    if (!cs || !cs.items || cs.items.length === 0) return null;
    const items = cs.items;

    const paletteFill = (tone?: DiagramNode['tone']) =>
      tone === 'success'
        ? '#059669'
        : tone === 'warning'
          ? '#D97706'
          : tone === 'accent'
            ? '#0284C7'
            : tone === 'neutral'
              ? '#64748B'
              : '#1D4ED8';

    if (cs.chartKind === 'proportion') {
      const total = items.reduce((sum, it) => sum + Math.max(0, it.value), 0) || 1;
      return (
        <div className="space-y-3 p-1.5">
          <div className="flex h-6 w-full overflow-hidden rounded-md border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
            {items.map((item) => {
              const pct = Math.max(4, (item.value / total) * 100);
              const isSelected = selectedNodeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={`${item.label}: ${item.formattedValue}`}
                  onClick={() => setSelectedNodeId(isSelected ? null : item.id)}
                  style={{ width: `${pct}%`, backgroundColor: paletteFill(item.tone) }}
                  className={`h-full transition-opacity focus:outline-none ${
                    isSelected ? 'ring-2 ring-inset ring-white dark:ring-slate-950' : 'hover:opacity-90'
                  }`}
                  aria-label={`${item.label}: ${item.formattedValue}`}
                />
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {items.map((item) => {
              const isSelected = selectedNodeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedNodeId(isSelected ? null : item.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70 dark:border-sky-400 dark:bg-sky-950/45'
                      : 'border-slate-200/90 bg-slate-50/60 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/45 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{ backgroundColor: paletteFill(item.tone) }}
                    />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {item.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                    {item.formattedValue}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (cs.chartKind === 'trend') {
      const svgW = 660;
      const svgH = 260;
      const padL = 54;
      const padR = 26;
      const padT = 28;
      const padB = 48;
      const plotW = svgW - padL - padR;
      const plotH = svgH - padT - padB;

      const vals = items.map((i) => i.value);
      const rawMax = Math.max(...vals);
      const rawMin = Math.min(0, Math.min(...vals));
      const maxV = rawMax + Math.max(1, (rawMax - rawMin) * 0.16);
      const minV = rawMin;

      const mapX = (idx: number) =>
        items.length === 1 ? padL + plotW / 2 : padL + (idx / (items.length - 1)) * plotW;
      const mapY = (val: number) =>
        padT + plotH - ((val - minV) / Math.max(0.001, maxV - minV)) * plotH;

      const pts = items.map((it, idx) => `${mapX(idx)},${mapY(it.value)}`).join(' ');
      const areaPts = `${padL},${padT + plotH} ${pts} ${mapX(items.length - 1)},${padT + plotH}`;

      return (
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={spec.title}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const y = padT + plotH * (1 - t);
            const tickVal = minV + (maxV - minV) * t;
            return (
              <g key={`t-${i}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400"
                >
                  {Number(tickVal.toFixed(1))}
                </text>
              </g>
            );
          })}
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + plotH}
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.4"
          />
          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            className="stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1.4"
          />
          <polygon points={areaPts} className="fill-blue-500/10 dark:fill-sky-400/15" />
          <polyline
            fill="none"
            stroke="#0284C7"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
          />
          {items.map((item, idx) => {
            const cx = mapX(idx);
            const cy = mapY(item.value);
            const isSelected = selectedNodeId === item.id;
            return (
              <g
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedNodeId(isSelected ? null : item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedNodeId(isSelected ? null : item.id);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 6.5 : 4.8}
                  fill="#0284C7"
                  className="stroke-white dark:stroke-slate-900"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy - 10}
                  textAnchor="middle"
                  className="fill-slate-800 font-mono text-[10px] font-bold dark:fill-sky-200"
                >
                  {item.formattedValue}
                </text>
                <text
                  x={cx}
                  y={padT + plotH + 18}
                  textAnchor="middle"
                  className="fill-slate-600 text-[10px] font-medium dark:fill-slate-300"
                >
                  {item.label.length > 16 ? `${item.label.slice(0, 15)}…` : item.label}
                </text>
              </g>
            );
          })}
        </svg>
      );
    }

    // Default: Crisp Horizontal/Vertical Bar Comparison Chart
    const svgW = 660;
    const rowH = 38;
    const padL = 178;
    const padR = 82;
    const padT = 16;
    const padB = 22;
    const svgH = padT + items.length * rowH + padB;
    const plotW = svgW - padL - padR;
    const maxVal = Math.max(...items.map((i) => i.value), 1);

    return (
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={spec.title}
      >
        {[0, 0.5, 1].map((t, i) => {
          const x = padL + plotW * t;
          return (
            <line
              key={`bg-${i}`}
              x1={x}
              y1={padT - 4}
              x2={x}
              y2={svgH - padB}
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="1"
            />
          );
        })}

        {items.map((item, idx) => {
          const y = padT + idx * rowH;
          const barW = Math.max(8, (item.value / maxVal) * plotW);
          const isSelected = selectedNodeId === item.id;
          return (
            <g
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedNodeId(isSelected ? null : item.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedNodeId(isSelected ? null : item.id);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              <text
                x={padL - 10}
                y={y + 18}
                textAnchor="end"
                className="fill-slate-700 text-[11px] font-medium dark:fill-slate-200"
              >
                {item.label.length > 24 ? `${item.label.slice(0, 23)}…` : item.label}
              </text>
              <rect
                x={padL}
                y={y + 5}
                width={plotW}
                height={20}
                rx={5}
                className="fill-slate-100 dark:fill-slate-800/70"
              />
              <rect
                x={padL}
                y={y + 5}
                width={barW}
                height={20}
                rx={5}
                fill={paletteFill(item.tone)}
                stroke={isSelected ? '#0F172A' : 'none'}
                strokeWidth={isSelected ? 1.5 : 0}
              />
              <text
                x={padL + barW + 8}
                y={y + 19}
                className="fill-slate-900 font-mono text-[11px] font-bold tabular-nums dark:fill-white"
              >
                {item.formattedValue}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderInfographic = () => {
    const info = spec.infographicSpec;
    if (!info || !info.pillars || info.pillars.length === 0) return null;

    return (
      <div className="space-y-3 p-1">
        <div className="rounded-lg border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-blue-700 dark:text-sky-400">
            {info.disciplineLabel}
          </p>
          <h6 className="mt-0.5 font-display text-sm font-bold text-slate-900 dark:text-white">
            {info.centralTheme}
          </h6>
          {info.themeDetail && (
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {info.themeDetail}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {info.pillars.map((pillar, idx) => {
            const isSelected = selectedNodeId === pillar.id;
            const toneBadge =
              pillar.tone === 'success'
                ? 'text-emerald-700 dark:text-emerald-300'
                : pillar.tone === 'warning'
                  ? 'text-amber-700 dark:text-amber-300'
                  : pillar.tone === 'accent'
                    ? 'text-sky-700 dark:text-sky-300'
                    : 'text-blue-700 dark:text-cyan-300';
            return (
              <button
                key={pillar.id}
                type="button"
                onClick={() => setSelectedNodeId(isSelected ? null : pillar.id)}
                aria-pressed={isSelected}
                className={`flex flex-col justify-between rounded-lg border p-3 text-left transition-colors ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/60 dark:border-sky-400 dark:bg-sky-950/40'
                    : 'border-slate-200/90 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`font-mono text-[11px] font-bold tabular-nums ${toneBadge}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {pillar.metricOrTag && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                        {pillar.metricOrTag}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-display text-xs font-semibold text-slate-900 dark:text-white">
                    {pillar.title}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {pillar.summary}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {info.synthesisTakeaway && (
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">Key Synthesis: </span>
            {info.synthesisTakeaway}
          </div>
        )}
      </div>
    );
  };

  // Ordered interactive items for step-by-step progression on sequential/timeline visuals
  const stepItems = useMemo(() => {
    if (spec.type === 'timeline' && spec.timelineEvents && spec.timelineEvents.length >= 2) {
      return spec.timelineEvents.map((e) => e.id);
    }
    if (spec.type === 'process_flow' && nodes.length >= 2) {
      return nodes.map((n) => n.id);
    }
    return [];
  }, [spec.type, spec.timelineEvents, nodes]);

  const activeStepIdx = selectedNodeId ? stepItems.indexOf(selectedNodeId) : -1;

  const handleStepDelta = (delta: number) => {
    if (stepItems.length === 0) return;
    if (activeStepIdx === -1) {
      setSelectedNodeId(delta > 0 ? stepItems[0] : stepItems[stepItems.length - 1]);
      return;
    }
    const nextIdx = (activeStepIdx + delta + stepItems.length) % stepItems.length;
    setSelectedNodeId(stepItems[nextIdx]);
  };

  return (
    <figure
      className={`my-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/80 dark:border-slate-700/80 dark:bg-slate-900/60 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8]/10 text-[#1D4ED8] dark:bg-sky-500/15 dark:text-sky-300">
            <TypeIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <figcaption className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
              {spec.title}
            </figcaption>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {typeLabel}
              {spec.subject ? ` · ${spec.subject}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {stepItems.length >= 2 && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <button
                type="button"
                onClick={() => handleStepDelta(-1)}
                aria-label="Previous stage"
                className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 items-center justify-center rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="px-1 font-mono text-[10.5px] tabular-nums">
                {activeStepIdx >= 0 ? `${activeStepIdx + 1}/${stepItems.length}` : 'Step'}
              </span>
              <button
                type="button"
                onClick={() => handleStepDelta(1)}
                aria-label="Next stage"
                className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 items-center justify-center rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {activeStepIdx >= 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  aria-label="Reset stage highlight"
                  className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {nodes.some((n) => n.detail) && stepItems.length < 2 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Info className="h-3 w-3" aria-hidden="true" />
              <span>Tap a block for notes</span>
            </span>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0B1426]">
        {spec.type === 'comparison_matrix' ? (
          renderComparisonMatrix()
        ) : spec.type === 'timeline' ? (
          renderTimeline()
        ) : spec.type === 'infographic' ? (
          renderInfographic()
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[520px] sm:min-w-0">
              {spec.type === 'cartesian_plot'
                ? renderCartesianPlotSvg()
                : spec.type === 'candlestick_chart'
                  ? renderCandlestickChartSvg()
                  : spec.type === 'data_chart'
                    ? renderDataChartSvg()
                    : spec.type === 'scientific_system'
                      ? renderScientificSystemSvg()
                      : renderProcessOrConceptSvg()}
            </div>
          </div>
        )}
      </div>

      {spec.type === 'cartesian_plot' && (spec.series?.length ?? 0) > 1 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 select-none">
          {spec.series?.map((s, idx) => (
            <span key={idx} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{
                  backgroundColor:
                    s.color === 'emerald'
                      ? '#10B981'
                      : s.color === 'amber'
                        ? '#F59E0B'
                        : s.color === 'cyan'
                          ? '#0284C7'
                          : '#1D4ED8',
                }}
              />
              {s.name}
            </span>
          ))}
        </div>
      )}

      {selectedNode && (selectedNode.detail || selectedNode.sublabel) && (
        <div className="mt-2.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-slate-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-slate-200 academic-selectable">
          <span className="font-semibold text-[#0F1E3D] dark:text-white">
            {selectedNode.label}:{' '}
          </span>
          <span>{selectedNode.detail || selectedNode.sublabel}</span>
        </div>
      )}

      {spec.caption && (
        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 academic-selectable">
          {spec.caption}
        </p>
      )}
    </figure>
  );
});

