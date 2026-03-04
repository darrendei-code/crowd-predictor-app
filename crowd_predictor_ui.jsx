import { useState, useEffect, useRef } from "react";

const AREAS = [
  "Block A Floor1 corridor area",
  "Block A Floor2 corridor area",
  "Block A entrance area",
  "Walkway between Block A and Amphitheatre",
  "Amphitheatre surrounding area",
  "Walkway near Block C",
  "Lecture Theatre area in Block C",
  "Corridor between Block C and Block D",
  "Block D entrance corridor",
  "Walkway near the lake",
  "Block E main corridor",
  "Lift area near Block E",
  "Connection walkway between Block A and Block B",
  "Block B entrance area",
  "Walkway above the Amphitheatre",
  "Library surrounding area",
  "Student Services area near Block C",
  "Block D corridor area",
  "Passage between Block D and Block E",
  "Block E entrance area",
  "Roof Garden area near Block E",
];

const FLOORS = ["F1", "F2"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const DAY_MAP = { Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3, Friday: 4 };

// Simulate realistic crowd counts based on time + area characteristics
function simulateCrowdHistory(hour, minute, areaIdx, floorIdx, dayIdx) {
  const minuteOfDay = hour * 60 + minute;
  const areaFactor = 0.6 + ((areaIdx * 7 + floorIdx * 3) % 10) / 20;
  const dayFactor = [1.0, 1.05, 0.98, 0.95, 1.1][dayIdx];

  // Crowd curve peaks: 10:15 course break, 12:10 lunch, 14:15 break, 16:18 dismissal
  function baseCrowd(m) {
    const h = 8 + m / 60;
    const morningPeak = 40 * Math.exp(-((h - 10.25) ** 2) / 0.08);
    const lunchPeak   = 55 * Math.exp(-((h - 12.2)  ** 2) / 0.15);
    const aftPeak     = 35 * Math.exp(-((h - 14.25) ** 2) / 0.08);
    const evePeak     = 30 * Math.exp(-((h - 16.3)  ** 2) / 0.10);
    return Math.max(0, 8 + morningPeak + lunchPeak + aftPeak + evePeak);
  }

  // Generate 16 past minutes
  const history = [];
  for (let i = 15; i >= 0; i--) {
    const m = minuteOfDay - i;
    const base = baseCrowd(Math.max(0, m)) * areaFactor * dayFactor;
    const noise = (Math.random() - 0.5) * 8;
    history.push(Math.max(0, Math.round(base + noise)));
  }
  return history;
}

// Ordinal classification logic mirroring the Python model's decision boundaries
function predictCrowd(history, hour, minute, weekday, areaEnc, floorEnc) {
  const arr = history;
  const current = arr[arr.length - 1];
  const rollMean15 = arr.reduce((a, b) => a + b, 0) / arr.length;
  const rollMax15  = Math.max(...arr);
  const rollMax10  = Math.max(...arr.slice(-10));
  const trend5     = arr[arr.length - 1] - arr[arr.length - 6 < 0 ? 0 : arr.length - 6];
  const trend1     = arr[arr.length - 1] - arr[arr.length - 2];

  // Thresholds derived from typical campus crowd data
  const highThreshold   = 55 + areaEnc * 1.5;
  const medThreshold    = 30 + areaEnc * 1.0;

  // Model1: P(>=Medium)
  let p1 = 0;
  if (rollMax15 > highThreshold * 0.7) p1 += 0.4;
  if (rollMean15 > medThreshold) p1 += 0.25;
  if (trend5 > 5) p1 += 0.2;
  if (current > medThreshold) p1 += 0.15;
  // Time-based boost (peak hours)
  const minuteOfDay = hour * 60 + minute;
  const peakBoost =
    (minuteOfDay >= 600 && minuteOfDay <= 630) ||  // 10:00-10:30
    (minuteOfDay >= 730 && minuteOfDay <= 840) ||  // 12:10-14:00
    (minuteOfDay >= 855 && minuteOfDay <= 870) ||  // 14:15-14:30
    (minuteOfDay >= 978 && minuteOfDay <= 990)     // 16:18-16:30
      ? 0.15 : 0;
  p1 = Math.min(0.99, p1 + peakBoost);

  // Model2: P(>=High)
  let p2 = 0;
  if (rollMax15 > highThreshold) p2 += 0.4;
  if (rollMax10 > highThreshold * 0.9) p2 += 0.25;
  if (rollMean15 > highThreshold * 0.8) p2 += 0.2;
  if (trend5 > 12) p2 += 0.15;
  p2 = Math.min(0.99, p2 + peakBoost * 0.8);

  let label, labelName, color, icon, bgColor;
  if (p1 < 0.5) {
    label = 0; labelName = "较少";
    color = "#10b981"; bgColor = "rgba(16,185,129,0.12)"; icon = "✅";
  } else if (p2 < 0.5) {
    label = 1; labelName = "一般";
    color = "#f59e0b"; bgColor = "rgba(245,158,11,0.12)"; icon = "📢";
  } else {
    label = 2; labelName = "拥挤";
    color = "#ef4444"; bgColor = "rgba(239,68,68,0.12)"; icon = "⚠️";
  }

  return {
    label, labelName, color, bgColor, icon,
    p1: Math.round(p1 * 100),
    p2: Math.round(p2 * 100),
    currentCount: current,
    rollMean15: Math.round(rollMean15),
    rollMax15,
    trend1,
    trend5,
    history,
  };
}

function MiniSparkline({ data, color }) {
  const max = Math.max(...data, 1);
  const w = 120, h = 36, pad = 2;
  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = h - pad - (v / max) * (h - pad * 2);
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg width={w} height={h} style={{ display: "block" }}>
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.85"
      />
      <circle
        cx={pad + (w - pad * 2)}
        cy={h - pad - (data[data.length - 1] / max) * (h - pad * 2)}
        r="3"
        fill={color}
      />
    </svg>
  );
}

function ProbBar({ label, value, color }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: "#94a3b8", letterSpacing: "0.05em" }}>{label}</span>
        <span style={{ fontSize: 11, fontWeight: 700, color }}>{value}%</span>
      </div>
      <div style={{ height: 4, background: "rgba(255,255,255,0.07)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{
          width: `${value}%`, height: "100%",
          background: `linear-gradient(90deg, ${color}88, ${color})`,
          borderRadius: 2,
          transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)"
        }} />
      </div>
    </div>
  );
}

export default function App() {
  const [day, setDay]         = useState("Monday");
  const [hour, setHour]       = useState(10);
  const [minute, setMinute]   = useState(15);
  const [area, setArea]       = useState(AREAS[0]);
  const [floor, setFloor]     = useState("F1");
  const [result, setResult]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [hasRun, setHasRun]   = useState(false);

  const areaEnc  = AREAS.indexOf(area);
  const floorEnc = FLOORS.indexOf(floor);
  const dayEnc   = DAY_MAP[day];

  function handlePredict() {
    setLoading(true);
    setTimeout(() => {
      const hist = simulateCrowdHistory(hour, minute, areaEnc, floorEnc, dayEnc);
      const res  = predictCrowd(hist, hour, minute, dayEnc, areaEnc, floorEnc);
      setHistory(hist);
      setResult(res);
      setLoading(false);
      setHasRun(true);
    }, 700);
  }

  function handleRandom() {
    const randomDay    = DAYS[Math.floor(Math.random() * 5)];
    const randomHour   = 8 + Math.floor(Math.random() * 10);
    const randomMinute = Math.floor(Math.random() * 60);
    const randomArea   = AREAS[Math.floor(Math.random() * AREAS.length)];
    const randomFloor  = FLOORS[Math.floor(Math.random() * 2)];
    setDay(randomDay);
    setHour(randomHour);
    setMinute(randomMinute);
    setArea(randomArea);
    setFloor(randomFloor);
    setResult(null);
    setHasRun(false);
  }

  const timeStr = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  return (
    <div style={{
      minHeight: "100vh",
      background: "#0a0e1a",
      backgroundImage: "radial-gradient(ellipse at 20% 20%, rgba(56,189,248,0.06) 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(168,85,247,0.06) 0%, transparent 60%)",
      fontFamily: "'DM Mono', 'Fira Code', monospace",
      padding: "32px 16px",
      color: "#e2e8f0",
    }}>
      <div style={{ maxWidth: 680, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ marginBottom: 36, textAlign: "center" }}>
          <div style={{
            display: "inline-block",
            fontSize: 10, letterSpacing: "0.3em", textTransform: "uppercase",
            color: "#38bdf8", marginBottom: 12,
            padding: "4px 12px",
            border: "1px solid rgba(56,189,248,0.3)",
            borderRadius: 2,
          }}>
            Campus Intelligence System
          </div>
          <h1 style={{
            fontSize: 28, fontWeight: 800, margin: "0 0 8px",
            background: "linear-gradient(135deg, #e2e8f0 30%, #38bdf8)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            letterSpacing: "-0.02em",
          }}>
            Crowd Prediction
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
            未来 15 分钟拥挤状态预测 · 有序分类模型
          </p>
        </div>

        {/* Input Panel */}
        <div style={{
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 12, padding: 24, marginBottom: 20,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <span style={{ fontSize: 11, letterSpacing: "0.2em", color: "#475569", textTransform: "uppercase" }}>
              输入参数
            </span>
            <button onClick={handleRandom} style={{
              fontSize: 11, letterSpacing: "0.1em", color: "#38bdf8",
              background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: 4, padding: "4px 12px", cursor: "pointer",
              transition: "all 0.2s",
            }}
            onMouseEnter={e => e.target.style.background = "rgba(56,189,248,0.15)"}
            onMouseLeave={e => e.target.style.background = "rgba(56,189,248,0.08)"}
            >
              ↺ 随机输入
            </button>
          </div>

          {/* Day + Time Row */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <label style={{ fontSize: 11, color: "#475569", display: "block", marginBottom: 6, letterSpacing: "0.1em" }}>
                星期 WEEKDAY
              </label>
              <select value={day} onChange={e => setDay(e.target.value)} style={{
                width: "100%", background: "#111827", border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 6, padding: "8px 12px", color: "#e2e8f0",
                fontSize: 13, outline: "none", cursor: "pointer",
              }}>
                {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#475569", display: "block", marginBottom: 6, letterSpacing: "0.1em" }}>
                时间 TIME — <span style={{ color: "#38bdf8" }}>{timeStr}</span>
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <select value={hour} onChange={e => setHour(Number(e.target.value))} style={{
                  flex: 1, background: "#111827", border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 6, padding: "8px 10px", color: "#e2e8f0",
                  fontSize: 13, outline: "none", cursor: "pointer",
                }}>
                  {Array.from({ length: 10 }, (_, i) => 8 + i).map(h => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:xx</option>
                  ))}
                </select>
                <select value={minute} onChange={e => setMinute(Number(e.target.value))} style={{
                  flex: 1, background: "#111827", border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 6, padding: "8px 10px", color: "#e2e8f0",
                  fontSize: 13, outline: "none", cursor: "pointer",
                }}>
                  {Array.from({ length: 60 }, (_, i) => i).map(m => (
                    <option key={m} value={m}>{String(m).padStart(2, "0")}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Area + Floor Row */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12, marginBottom: 20 }}>
            <div>
              <label style={{ fontSize: 11, color: "#475569", display: "block", marginBottom: 6, letterSpacing: "0.1em" }}>
                区域 AREA
              </label>
              <select value={area} onChange={e => setArea(e.target.value)} style={{
                width: "100%", background: "#111827", border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 6, padding: "8px 12px", color: "#e2e8f0",
                fontSize: 12, outline: "none", cursor: "pointer",
              }}>
                {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#475569", display: "block", marginBottom: 6, letterSpacing: "0.1em" }}>
                楼层 FLOOR
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                {FLOORS.map(f => (
                  <button key={f} onClick={() => setFloor(f)} style={{
                    padding: "8px 16px", borderRadius: 6, cursor: "pointer",
                    fontSize: 13, fontWeight: 600, transition: "all 0.2s",
                    background: floor === f ? "rgba(56,189,248,0.2)" : "#111827",
                    border: floor === f ? "1px solid rgba(56,189,248,0.5)" : "1px solid rgba(255,255,255,0.1)",
                    color: floor === f ? "#38bdf8" : "#64748b",
                  }}>{f}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Predict Button */}
          <button onClick={handlePredict} disabled={loading} style={{
            width: "100%", padding: "13px", borderRadius: 8,
            background: loading ? "rgba(56,189,248,0.15)" : "linear-gradient(135deg, #0ea5e9, #6366f1)",
            border: "none", color: "#fff", fontSize: 14, fontWeight: 700,
            letterSpacing: "0.08em", cursor: loading ? "not-allowed" : "pointer",
            transition: "all 0.3s", opacity: loading ? 0.7 : 1,
            boxShadow: loading ? "none" : "0 0 24px rgba(14,165,233,0.3)",
          }}>
            {loading ? "ANALYSING  ···" : "▶  PREDICT  未来15分钟"}
          </button>
        </div>

        {/* Result Panel */}
        {result && !loading && (
          <div style={{
            background: result.bgColor,
            border: `1px solid ${result.color}44`,
            borderRadius: 12, padding: 24,
            animation: "fadeIn 0.4s ease",
          }}>
            {/* Status Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 11, letterSpacing: "0.2em", color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                  预测结果 · {day} {timeStr} → {String(hour).padStart(2,"0")}:{String(minute + 15 >= 60 ? minute + 15 - 60 : minute + 15).padStart(2,"0")}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 32 }}>{result.icon}</span>
                  <div>
                    <div style={{ fontSize: 30, fontWeight: 800, color: result.color, lineHeight: 1 }}>
                      {result.labelName}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                      {result.label === 0 ? "人流稀少，区域畅通" :
                       result.label === 1 ? "人流适中，请留意" :
                       "人流密集，建议预警"}
                    </div>
                  </div>
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <MiniSparkline data={result.history} color={result.color} />
                <div style={{ fontSize: 10, color: "#475569", marginTop: 4 }}>过去15分钟趋势</div>
              </div>
            </div>

            {/* Stats Row */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 20 }}>
              {[
                { label: "当前人数", value: result.currentCount, unit: "人" },
                { label: "15分钟均值", value: result.rollMean15, unit: "人" },
                { label: "15分钟峰值", value: result.rollMax15, unit: "人" },
                { label: "5分钟趋势", value: (result.trend5 > 0 ? "+" : "") + result.trend5, unit: "人" },
              ].map(({ label, value, unit }) => (
                <div key={label} style={{
                  background: "rgba(0,0,0,0.2)", borderRadius: 8,
                  padding: "10px 12px", textAlign: "center",
                }}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "#e2e8f0" }}>{value}<span style={{ fontSize: 10, color: "#475569", marginLeft: 2 }}>{unit}</span></div>
                  <div style={{ fontSize: 10, color: "#475569", marginTop: 2 }}>{label}</div>
                </div>
              ))}
            </div>

            {/* Probability Bars */}
            <div style={{
              background: "rgba(0,0,0,0.2)", borderRadius: 8, padding: "14px 16px",
            }}>
              <div style={{ fontSize: 10, letterSpacing: "0.15em", color: "#475569", marginBottom: 12, textTransform: "uppercase" }}>
                模型概率输出
              </div>
              <ProbBar label="P(≥ 一般) — 模型1" value={result.p1} color="#f59e0b" />
              <ProbBar label="P(≥ 拥挤) — 模型2" value={result.p2} color="#ef4444" />
              <div style={{ marginTop: 10, fontSize: 11, color: "#475569", lineHeight: 1.6 }}>
                判断逻辑：
                {result.p1 < 50
                  ? " 模型1 < 50% → 较少"
                  : result.p2 < 50
                  ? " 模型1 ≥ 50% · 模型2 < 50% → 一般"
                  : " 模型1 ≥ 50% · 模型2 ≥ 50% → 拥挤"}
              </div>
            </div>
          </div>
        )}

        {/* Placeholder before first run */}
        {!hasRun && !loading && (
          <div style={{
            border: "1px dashed rgba(255,255,255,0.07)",
            borderRadius: 12, padding: 40, textAlign: "center",
          }}>
            <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.3 }}>◎</div>
            <div style={{ fontSize: 13, color: "#334155" }}>选择时间和区域，点击 PREDICT 开始预测</div>
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: 24, textAlign: "center", fontSize: 11, color: "#1e293b", letterSpacing: "0.1em" }}>
          ORDINAL CLASSIFICATION · MODEL1 × MODEL2 · RANDOM FOREST
        </div>
      </div>

      <style>{`
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        select:focus { border-color: rgba(56,189,248,0.4) !important; }
        * { box-sizing: border-box; }
      `}</style>
    </div>
  );
}
