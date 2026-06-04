import { useState, useEffect, useReducer, useRef } from "react";
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ComposedChart } from "recharts";

// ─── PROGRAM STRUCTURE ────────────────────────────────────────────────────────
const PROGRAM = {
  1: [
    { key: "squat_t1",        name: "Squat",          tier: 1 },
    { key: "bench_t2",        name: "Bench Press",    tier: 2 },
    { key: "lat_pulldown_t3", name: "Lat Pulldown",   tier: 3 },
  ],
  2: [
    { key: "ohp_t1",          name: "Overhead Press", tier: 1 },
    { key: "deadlift_t2",     name: "Deadlift",       tier: 2 },
    { key: "db_row_t3",       name: "Dumbbell Row",   tier: 3 },
  ],
  3: [
    { key: "bench_t1",        name: "Bench Press",    tier: 1 },
    { key: "squat_t2",        name: "Squat",          tier: 2 },
    { key: "lat_pulldown_t3", name: "Lat Pulldown",   tier: 3 },
  ],
  4: [
    { key: "deadlift_t1",     name: "Deadlift",       tier: 1 },
    { key: "ohp_t2",          name: "Overhead Press", tier: 2 },
    { key: "db_row_t3",       name: "Dumbbell Row",   tier: 3 },
  ],
};

// "+" = AMRAP on last set per GZCLP spec
const T1_STAGES  = ["5×3+", "6×2+", "10×1+"];
const T2_STAGES  = ["3×10", "3×8",  "3×6"  ];
const T3_STAGE   = "3×15+";

const STAGE_RX = {
  "5×3+":  { sets: 5,  reps: 3  },
  "6×2+":  { sets: 6,  reps: 2  },
  "10×1+": { sets: 10, reps: 1  },
  "3×10":  { sets: 3,  reps: 10 },
  "3×8":   { sets: 3,  reps: 8  },
  "3×6":   { sets: 3,  reps: 6  },
  "3×15+": { sets: 3,  reps: 15 },
};

// +5 lbs = +2.5 kg (upper) | +10 lbs = +5 kg (squat/DL)
const INCREMENTS = {
  squat_t1: 5, deadlift_t1: 5, squat_t2: 5, deadlift_t2: 5,
  bench_t1: 2.5, bench_t2: 2.5, ohp_t1: 2.5, ohp_t2: 2.5,
  lat_pulldown_t3: 2.5, db_row_t3: 2.5,
};

const START_WEIGHTS = {
  squat_t1: 60, bench_t2: 40, lat_pulldown_t3: 35,
  ohp_t1: 30,   deadlift_t2: 80, db_row_t3: 20,
  bench_t1: 40, squat_t2: 50, deadlift_t1: 80, ohp_t2: 30,
};

const ALL_KEYS = [
  "squat_t1","bench_t1","ohp_t1","deadlift_t1",
  "bench_t2","squat_t2","deadlift_t2","ohp_t2",
  "lat_pulldown_t3","db_row_t3",
];

// ─── MUSCLE GROUPS ────────────────────────────────────────────────────────────
const MUSCLE_GROUPS = [
  "Quadriceps","Hamstrings","Glutes","Calves",
  "Chest","Triceps","Shoulders",
  "Lats","Biceps","Traps","Rear Deltoid",
  "Core","Lower Back",
];

const MUSCLE_CATEGORY = {
  Quadriceps:"Legs", Hamstrings:"Legs", Glutes:"Legs", Calves:"Legs",
  Chest:"Push", Triceps:"Push", Shoulders:"Push",
  Lats:"Pull", Biceps:"Pull", Traps:"Pull", "Rear Deltoid":"Pull",
  Core:"Core", "Lower Back":"Core",
};

const CATEGORY_COLOR = { Push:"#4488ff", Pull:"#a855f7", Legs:"#ff5c00", Core:"#22c55e" };

const EXERCISE_MUSCLES = {
  squat_t1:        { primary:["Quadriceps"],          secondary:["Glutes","Hamstrings","Core"] },
  squat_t2:        { primary:["Quadriceps"],          secondary:["Glutes","Hamstrings","Core"] },
  deadlift_t1:     { primary:["Hamstrings","Glutes"], secondary:["Lower Back","Quadriceps","Traps"] },
  deadlift_t2:     { primary:["Hamstrings","Glutes"], secondary:["Lower Back","Quadriceps","Traps"] },
  bench_t1:        { primary:["Chest"],               secondary:["Triceps","Shoulders"] },
  bench_t2:        { primary:["Chest"],               secondary:["Triceps","Shoulders"] },
  ohp_t1:          { primary:["Shoulders"],           secondary:["Triceps","Chest"] },
  ohp_t2:          { primary:["Shoulders"],           secondary:["Triceps","Chest"] },
  lat_pulldown_t3: { primary:["Lats"],                secondary:["Biceps","Rear Deltoid"] },
  db_row_t3:       { primary:["Lats"],                secondary:["Biceps","Rear Deltoid","Traps"] },
};

function getSessionMuscles(session, customExercises=[], removedExercises={}) {
  const primary=new Set(), secondary=new Set();
  PROGRAM[session.day]?.forEach(({ key }) => {
    const log = session.logs?.[key];
    if (!log?.weight) return;
    if ((removedExercises?.[session.day]||[]).includes(key)) return;
    const m = EXERCISE_MUSCLES[key];
    if (m) { m.primary.forEach(x=>primary.add(x)); m.secondary.forEach(x=>secondary.add(x)); }
  });
  (customExercises||[]).filter(ce=>ce.days?.includes(session.day)).forEach(ce=>{
    const log = session.logs?.[ce.id];
    if (!log?.weight) return;
    (ce.muscles?.primary||[]).forEach(x=>primary.add(x));
    (ce.muscles?.secondary||[]).forEach(x=>secondary.add(x));
  });
  return { primary:[...primary], secondary:[...secondary] };
}

// ─── PROGRESSION ENGINE ───────────────────────────────────────────────────────
// Per https://thefitness.wiki/routines/gzclp/
//
// T1  5×3+ → 6×2+ → 10×1+ → RESET
//   Success : weight += increment, same stage
//   Failure : advance stage immediately (same weight) — ONE failure = stage down
//   Reset   : 85% of current weight, back to 5×3+
//
// T2  3×10 → 3×8 → 3×6 → RESET
//   Success : weight += increment, same stage
//   Failure : advance stage immediately — ONE failure = stage down
//   Reset   : last 3×10 weight + 7.5 kg, back to 3×10
//
// T3  3×15+  (no automatic stage changes; advance weight when AMRAP set hits 25 reps)

function mkEx(key) {
  const tier = key.endsWith("_t1") ? 1 : key.endsWith("_t2") ? 2 : 3;
  const w    = START_WEIGHTS[key] || 20;
  return {
    key, tier,
    stage:             tier === 1 ? "5×3+" : tier === 2 ? "3×10" : T3_STAGE,
    weight:            w,
    totalSessions:     0,
    stageChanges:      [],
    resets:            [],
    atMax:             w,
    lastStage1Weight:  w,   // T2 reset anchor: last weight completed at 3×10
  };
}

function epley(w, r) {
  if (!w || !r) return 0;
  return r === 1 ? w : Math.round(w * (1 + r / 30));
}

function snap(kg) { return Math.round(kg * 2) / 2; }   // round to nearest 0.5 kg

function progress(ex, success, date) {
  const { tier, stage, weight, key } = ex;

  // ── T3: no automatic stage / weight changes ───────────────────────────────
  if (tier === 3) {
    return { ...ex, totalSessions: ex.totalSessions + 1, atMax: Math.max(ex.atMax, weight) };
  }

  const stages     = tier === 1 ? T1_STAGES : T2_STAGES;
  const startStage = stages[0];
  const inc        = INCREMENTS[key] || 2.5;

  // ── Success: same stage, weight up ───────────────────────────────────────
  if (success) {
    const nw = snap(weight + inc);
    const lastStage1Weight = (tier === 2 && stage === "3×10") ? weight : ex.lastStage1Weight;
    return {
      ...ex,
      weight: nw,
      totalSessions: ex.totalSessions + 1,
      atMax: Math.max(ex.atMax, nw),
      lastStage1Weight,
    };
  }

  // ── Failure: advance stage immediately (same weight) ─────────────────────
  const idx = stages.indexOf(stage);

  if (idx < stages.length - 1) {
    const nextStage = stages[idx + 1];
    return {
      ...ex,
      stage:         nextStage,
      totalSessions: ex.totalSessions + 1,
      stageChanges:  [...ex.stageChanges, { date, from: stage, to: nextStage, weight, type: "down" }],
    };
  }

  // ── Failure at last stage → RESET ─────────────────────────────────────────
  let resetWeight;
  if (tier === 1) {
    // T1: 85% of current training max
    resetWeight = Math.max(snap(weight * 0.85), 20);
  } else {
    // T2: last 3×10 weight + 7.5 kg (~15 lbs)
    const base = ex.lastStage1Weight || weight * 0.75;
    resetWeight = Math.max(snap(base + 7.5), 20);
  }

  return {
    ...ex,
    stage:         startStage,
    weight:        resetWeight,
    totalSessions: ex.totalSessions + 1,
    resets:        [...ex.resets, { date, fromStage: stage, fromW: weight, toW: resetWeight }],
    stageChanges:  [...ex.stageChanges, { date, from: stage, to: startStage, weight, type: "reset", rw: resetWeight }],
  };
}

function plateCalc(target, bar = 20) {
  const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
  let rem = (target - bar) / 2;
  if (rem < 0) return [];
  const out = [];
  for (const p of PLATES) { while (rem >= p - 0.01) { out.push(p); rem -= p; } }
  return out;
}

// ─── STATE ────────────────────────────────────────────────────────────────────
function initState() {
  const exerciseStates = {};
  ALL_KEYS.forEach(k => { exerciseStates[k] = mkEx(k); });
  return { sessions: [], exerciseStates, customExercises: [], removedExercises: {}, currentDay: 1, prs: {}, settings: { barWeight: 20 } };
}

function reducer(state, action) {
  switch (action.type) {

    case "LOG_SESSION": {
      const { day, logs, date } = action.payload;
      const session = { id: `${Date.now()}`, date: date || new Date().toISOString(), day, logs };
      const exs     = { ...state.exerciseStates };
      const prs     = { ...state.prs };

      // Standard exercises
      PROGRAM[day].forEach(({ key, tier }) => {
        const log = logs[key];
        if (!log || log.weight == null) return;
        if (tier === 3) {
          const nextW = log.hit25plus ? snap(log.weight + 2.5) : log.weight;
          exs[key] = { ...exs[key], weight: nextW, atMax: Math.max(exs[key].atMax, log.weight), totalSessions: exs[key].totalSessions + 1 };
        } else {
          exs[key] = progress({ ...exs[key] }, log.success, session.date);
          if (log.manualStage) exs[key] = { ...exs[key], stage: log.manualStage };
        }
        if (log.success && log.weight && log.reps) {
          const rm   = epley(log.weight, log.reps);
          const base = key.replace(/_t[123]$/, "");
          if (!prs[base] || rm > prs[base].value)
            prs[base] = { value: rm, date: session.date, weight: log.weight, reps: log.reps };
        }
      });

      // Custom exercises for this day
      (state.customExercises || []).filter(ce => ce.days?.includes(day)).forEach(ce => {
        const log = logs[ce.id];
        if (!log || log.weight == null) return;
        const cur = exs[ce.id] || { ...mkEx(ce.id), tier: ce.tier, stage: ce.tier===1?"5×3+":ce.tier===2?"3×10":T3_STAGE };
        if (ce.tier === 3) {
          const nextW = log.hit25plus ? snap(log.weight + 2.5) : log.weight;
          exs[ce.id] = { ...cur, weight: nextW, atMax: Math.max(cur.atMax||0, log.weight), totalSessions: (cur.totalSessions||0)+1 };
        } else {
          exs[ce.id] = progress({ ...cur, key: ce.id }, log.success, session.date);
          if (log.manualStage) exs[ce.id] = { ...exs[ce.id], stage: log.manualStage };
        }
      });

      return { ...state, sessions: [...state.sessions, session], exerciseStates: exs, prs, currentDay: day === 4 ? 1 : day + 1 };
    }

    case "SET_WEIGHT":
      return { ...state, exerciseStates: { ...state.exerciseStates, [action.key]: { ...state.exerciseStates[action.key], weight: action.weight } } };

    case "SET_STAGE":
      return { ...state, exerciseStates: { ...state.exerciseStates, [action.key]: { ...state.exerciseStates[action.key], stage: action.stage } } };

    case "DEL_SESSION":
      return { ...state, sessions: state.sessions.filter(s => s.id !== action.id) };

    case "EDIT_SESSION":
      return { ...state, sessions: state.sessions.map(s => s.id === action.id ? { ...s, ...action.patch } : s) };

    case "ADD_CUSTOM_EX": {
      const { id, name, tier, days, startWeight, muscles } = action.ex;
      const stage = tier === 1 ? "5×3+" : tier === 2 ? "3×10" : T3_STAGE;
      const w = startWeight || 20;
      return {
        ...state,
        customExercises: [...(state.customExercises||[]), { id, name, tier, days, muscles: muscles||{primary:[],secondary:[]} }],
        exerciseStates: { ...state.exerciseStates, [id]: { key:id, tier, stage, weight:w, totalSessions:0, stageChanges:[], resets:[], atMax:w, lastStage1Weight:w } },
      };
    }

    case "DEL_CUSTOM_EX": {
      const { [action.id]: _removed, ...restExs } = state.exerciseStates;
      return { ...state, customExercises: (state.customExercises||[]).filter(e=>e.id!==action.id), exerciseStates: restExs };
    }

    // Remove a custom exercise from one specific day; delete it entirely if no days remain
    case "REMOVE_CUSTOM_FROM_DAY": {
      const updated = (state.customExercises||[]).map(ce => {
        if (ce.id !== action.id) return ce;
        const newDays = ce.days.filter(d => d !== action.day);
        return newDays.length > 0 ? { ...ce, days: newDays } : null;
      }).filter(Boolean);
      // If the exercise was fully removed, clean up its state too
      const stillExists = updated.some(ce => ce.id === action.id);
      const newExStates = stillExists ? state.exerciseStates : (() => { const { [action.id]: _, ...rest } = state.exerciseStates; return rest; })();
      return { ...state, customExercises: updated, exerciseStates: newExStates };
    }

    case "REMOVE_BUILTIN_EX": {
      const cur = state.removedExercises?.[action.day] || [];
      if (cur.includes(action.key)) return state;
      return { ...state, removedExercises: { ...state.removedExercises, [action.day]: [...cur, action.key] } };
    }

    case "RESTORE_BUILTIN_EX": {
      const cur = state.removedExercises?.[action.day] || [];
      return { ...state, removedExercises: { ...state.removedExercises, [action.day]: cur.filter(k=>k!==action.key) } };
    }

    case "IMPORT": {
      const d = action.data;
      return { ...initState(), ...d, exerciseStates: { ...initState().exerciseStates, ...(d.exerciseStates || {}) }, customExercises: d.customExercises || [], removedExercises: d.removedExercises || {} };
    }

    case "RESET": return initState();

    case "UPD_SETTINGS":
      return { ...state, settings: { ...state.settings, ...action.settings } };

    default: return state;
  }
}

function usePersist() {
  return useReducer(reducer, null, () => {
    try {
      const s = localStorage.getItem("gzclp_v4");
      if (s) { const d = JSON.parse(s); return { ...initState(), ...d, exerciseStates: { ...initState().exerciseStates, ...(d.exerciseStates || {}) } }; }
    } catch {}
    return initState();
  });
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const fmtD  = iso => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" }) : "—";
const fmtDS = iso => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—";

const stageCol = s => {
  if (s === "5×3+"  || s === "3×10")  return "#22c55e";
  if (s === "6×2+"  || s === "3×8")   return "#f59e0b";
  if (s === "10×1+" || s === "3×6")   return "#ef4444";
  if (s === T3_STAGE)                  return "#a855f7";
  return "#6b7280";
};
const tierCol  = t  => t === 1 ? "#ff5c00" : t === 2 ? "#4488ff" : "#a855f7";
const exLabel  = key => ({ squat_t1:"Squat",bench_t1:"Bench",ohp_t1:"OHP",deadlift_t1:"Deadlift",bench_t2:"Bench",squat_t2:"Squat",deadlift_t2:"Deadlift",ohp_t2:"OHP",lat_pulldown_t3:"Lat Pull",db_row_t3:"DB Row" }[key] || key);

// Returns the name of the T1 exercise active on a given day (drives day labels everywhere)
const getDayName = (day, state) => {
  const removed  = state.removedExercises?.[day] || [];
  const builtIn  = PROGRAM[day]?.find(e => e.tier === 1);
  if (builtIn && !removed.includes(builtIn.key)) return builtIn.name;
  const customT1 = (state.customExercises||[]).find(ce => ce.tier===1 && ce.days?.includes(day));
  return customT1 ? customT1.name : `Day ${day}`;
};

function nextFailNote(ex) {
  if (ex.tier === 3) return null;
  const stages = ex.tier === 1 ? T1_STAGES : T2_STAGES;
  const idx    = stages.indexOf(ex.stage);
  if (idx < stages.length - 1) return `Stage down → ${stages[idx + 1]} (same weight)`;
  return ex.tier === 1 ? "Reset → 85% weight, back to 5×3+" : "Reset → 3×10 weight + 7.5 kg";
}

// ─── DESIGN TOKENS ───────────────────────────────────────────────────────────
const C = { bg:"#07070e",surf:"#0f0f1a",card:"#141420",card2:"#1a1a28",border:"rgba(255,255,255,0.07)",orange:"#ff5c00",blue:"#4488ff",purple:"#a855f7",text:"#dddde8",muted:"#5a5a72",success:"#22c55e",danger:"#ef4444",warn:"#f59e0b" };
const cardSt  = { background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:20 };
const inpSt   = { background:C.card2,border:`1px solid rgba(255,255,255,0.1)`,borderRadius:8,color:C.text,padding:"9px 12px",fontSize:14,fontFamily:"'JetBrains Mono',monospace",width:"100%",transition:"border 0.15s" };
const lblSt   = { fontSize:11,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.muted,marginBottom:5,display:"block" };
const badgeSt = col => ({ background:`${col}22`,color:col,padding:"3px 10px",borderRadius:20,fontSize:12,fontWeight:700,display:"inline-block",letterSpacing:"0.04em" });
const btnSt   = sm  => ({ padding:sm?"7px 14px":"11px 22px",borderRadius:8,border:"none",cursor:"pointer",fontWeight:700,fontSize:sm?12:14,fontFamily:"inherit",transition:"all 0.15s" });

const CT = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:C.card2,border:`1px solid ${C.border}`,borderRadius:8,padding:"10px 14px",fontSize:13 }}>
      <div style={{ color:C.muted,marginBottom:6,fontSize:12 }}>{label}</div>
      {payload.map((p,i) => <div key={i} style={{ color:p.color||C.text,fontFamily:"'JetBrains Mono',monospace" }}>{p.name}: <strong>{p.value}{p.unit||""}</strong></div>)}
    </div>
  );
};

// ─── DASHBOARD ───────────────────────────────────────────────────────────────
function Dashboard({ state, dispatch, goLog }) {
  const { currentDay, exerciseStates, sessions, prs } = state;
  const removed    = state.removedExercises?.[currentDay] || [];
  const todayEx    = PROGRAM[currentDay].filter(e => !removed.includes(e.key));
  const todayCust  = (state.customExercises||[]).filter(ce => ce.days?.includes(currentDay));
  const dayName    = getDayName(currentDay, state);
  const last10  = sessions.slice(-10);
  // Per-tier success rates (T1 + T2) and T3 progression hits, last 10 sessions
  const tierRate = (t) => {
    const builtInKeys = ALL_KEYS.filter(k => k.endsWith(`_t${t}`));
    const customKeys  = (state.customExercises||[]).filter(ce=>ce.tier===t).map(ce=>ce.id);
    const keys = [...builtInKeys, ...customKeys];
    let tot = 0, suc = 0;
    last10.forEach(s => {
      keys.forEach(k => {
        const l = s.logs?.[k];
        if (l?.weight != null) { tot++; if (l.success) suc++; }
      });
    });
    return tot > 0 ? Math.round((suc / tot) * 100) : null;
  };
  const t3Progression = () => {
    const keys = [...ALL_KEYS.filter(k=>k.endsWith('_t3')), ...(state.customExercises||[]).filter(ce=>ce.tier===3).map(ce=>ce.id)];
    let hits = 0, total = 0;
    last10.forEach(s => { keys.forEach(k => { const l=s.logs?.[k]; if(l?.weight!=null){total++; if(l.hit25plus) hits++;} }); });
    return { hits, total };
  };
  const recent  = [...sessions].reverse().slice(0,6);

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:20 }}>
      {/* Hero */}
      <div style={{ ...cardSt,border:"1px solid rgba(255,92,0,0.25)",position:"relative",overflow:"hidden" }}>
        <div style={{ position:"absolute",top:-40,right:-40,width:160,height:160,background:"rgba(255,92,0,0.04)",borderRadius:"50%",pointerEvents:"none" }} />
        <div style={{ position:"absolute",top:0,right:0,width:3,height:"100%",background:"linear-gradient(to bottom,#ff5c00,transparent)" }} />
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:12 }}>
          <div>
            <div style={{ fontSize:11,color:C.orange,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:6 }}>Up Next</div>
            <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:32,lineHeight:1 }}>{dayName}</div>
            <div style={{ fontSize:12,color:C.muted,marginTop:4 }}>Day {currentDay} of 4 · {sessions.length} sessions logged</div>
          </div>
          <button style={{ ...btnSt(),background:C.orange,color:"#fff",padding:"14px 28px",fontSize:15,borderRadius:10,boxShadow:"0 0 24px rgba(255,92,0,0.3)" }} onClick={goLog}>▶ Start Workout</button>
        </div>
        <div style={{ height:1,background:C.border,margin:"16px 0" }} />
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(190px,1fr))",gap:12 }}>
          {todayEx.map(({ key,name,tier }) => {
            const ex  = exerciseStates[key];
            const rx  = STAGE_RX[ex.stage] || {};
            const nfn = nextFailNote(ex);
            return (
              <div key={key} style={{ background:"rgba(255,255,255,0.025)",borderRadius:8,padding:14,borderLeft:`3px solid ${tierCol(tier)}` }}>
                <div style={{ fontSize:10,color:tierCol(tier),fontWeight:700,textTransform:"uppercase",marginBottom:3 }}>Tier {tier}</div>
                <div style={{ fontWeight:600,fontSize:15,marginBottom:10 }}>{name}</div>
                <div style={{ display:"flex",gap:10,alignItems:"center",flexWrap:"wrap" }}>
                  <span style={{ fontFamily:"'Russo One',sans-serif",fontSize:22,color:C.orange }}>{ex.weight}<span style={{ fontSize:12,color:C.muted }}>kg</span></span>
                  <span style={badgeSt(stageCol(ex.stage))}>{ex.stage}</span>
                  {tier!==3 && <span style={{ fontSize:12,color:C.muted }}>{rx.sets}×{rx.reps}</span>}
                </div>
                {nfn && <div style={{ marginTop:8,fontSize:11,color:C.muted }}>Fail → {nfn}</div>}
              </div>
            );
          })}
          {todayCust.map(ce => {
            const ex  = exerciseStates[ce.id] || { stage: ce.tier===1?"5×3+":ce.tier===2?"3×10":T3_STAGE, weight:20, tier:ce.tier };
            const rx  = STAGE_RX[ex.stage] || {};
            const nfn = nextFailNote(ex);
            return (
              <div key={ce.id} style={{ background:"rgba(255,255,255,0.025)",borderRadius:8,padding:14,borderLeft:`3px solid ${tierCol(ce.tier)}`,borderTop:"1px solid rgba(255,255,255,0.1)" }}>
                <div style={{ fontSize:10,color:tierCol(ce.tier),fontWeight:700,textTransform:"uppercase",marginBottom:3 }}>Tier {ce.tier} · Custom</div>
                <div style={{ fontWeight:600,fontSize:15,marginBottom:10 }}>{ce.name}</div>
                <div style={{ display:"flex",gap:10,alignItems:"center",flexWrap:"wrap" }}>
                  <span style={{ fontFamily:"'Russo One',sans-serif",fontSize:22,color:C.orange }}>{ex.weight}<span style={{ fontSize:12,color:C.muted }}>kg</span></span>
                  <span style={badgeSt(stageCol(ex.stage))}>{ex.stage}</span>
                  {ce.tier!==3 && <span style={{ fontSize:12,color:C.muted }}>{rx.sets}×{rx.reps}</span>}
                </div>
                {nfn && <div style={{ marginTop:8,fontSize:11,color:C.muted }}>Fail → {nfn}</div>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Stats */}
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:12 }}>
        {[{l:"Sessions",v:sessions.length,a:C.text},{l:"Cycle Day",v:`${currentDay}/4`,a:C.orange}].map(({l,v,a})=>(
          <div key={l} style={{ ...cardSt,textAlign:"center",padding:16 }}>
            <div style={{ fontSize:10,color:C.muted,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:4 }}>{l}</div>
            <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:24,color:a }}>{v}</div>
          </div>
        ))}
      </div>

      {/* Per-tier metrics */}
      <div style={{ display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12 }}>
        {[1,2].map(t => {
          const r = tierRate(t);
          const col = r == null ? C.muted : r >= 70 ? C.success : r >= 40 ? C.warn : C.danger;
          return (
            <div key={t} style={{ ...cardSt, padding:16, borderTop:`3px solid ${tierCol(t)}` }}>
              <div style={{ fontSize:10,color:tierCol(t),fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:4 }}>Tier {t} Success</div>
              <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:28,color:col }}>{r != null ? `${r}%` : "—"}</div>
              <div style={{ fontSize:11,color:C.muted,marginTop:2 }}>last 10 sessions</div>
            </div>
          );
        })}
        {(() => {
          const { hits, total } = t3Progression();
          const col = total === 0 ? C.muted : hits > 0 ? C.purple : C.muted;
          return (
            <div style={{ ...cardSt, padding:16, borderTop:`3px solid ${tierCol(3)}` }}>
              <div style={{ fontSize:10,color:tierCol(3),fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:4 }}>T3 Progression</div>
              <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:28,color:col }}>{total > 0 ? hits : "—"}</div>
              <div style={{ fontSize:11,color:C.muted,marginTop:2 }}>last 10 sessions</div>
            </div>
          );
        })()}
      </div>

      {/* PRs */}
      {Object.keys(prs).length>0 && (
        <div style={cardSt}>
          <div style={{ fontSize:13,fontWeight:700,color:C.warn,marginBottom:14 }}>🏆 Personal Records (Est. 1RM)</div>
          <div style={{ display:"flex",flexWrap:"wrap",gap:10 }}>
            {Object.entries(prs).map(([lift,pr])=>(
              <div key={lift} style={{ background:"rgba(251,191,36,0.07)",border:"1px solid rgba(251,191,36,0.2)",borderRadius:8,padding:"10px 16px" }}>
                <div style={{ fontSize:11,color:C.muted,textTransform:"capitalize",marginBottom:2 }}>{lift.replace("_"," ")}</div>
                <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:24,color:C.warn }}>{pr.value}<span style={{ fontSize:12,color:C.muted }}>kg</span></div>
                <div style={{ fontSize:11,color:C.muted }}>{pr.weight}kg × {pr.reps} · {fmtD(pr.date)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All-lifts table */}
      <div style={cardSt}>
        <div style={{ fontSize:13,fontWeight:700,marginBottom:14 }}>All Lift States</div>
        <div style={{ overflowX:"auto" }}>
          <table style={{ width:"100%",borderCollapse:"collapse",fontSize:13 }}>
            <thead>
              <tr style={{ borderBottom:`1px solid ${C.border}` }}>
                {["Exercise","Tier","Weight","Stage","Scheme","On Fail","Sessions"].map(h=>(
                  <th key={h} style={{ textAlign:"left",padding:"6px 10px",color:C.muted,fontWeight:700,fontSize:10,textTransform:"uppercase",letterSpacing:"0.06em",whiteSpace:"nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ALL_KEYS.map(key=>{
                const ex  = exerciseStates[key];
                const rx  = STAGE_RX[ex.stage]||{};
                const nfn = nextFailNote(ex);
                return (
                  <tr key={key} style={{ borderBottom:"1px solid rgba(255,255,255,0.03)" }}>
                    <td style={{ padding:"8px 10px",fontWeight:500 }}>{exLabel(key)}</td>
                    <td style={{ padding:"8px 10px" }}><span style={badgeSt(tierCol(ex.tier))}>T{ex.tier}</span></td>
                    <td style={{ padding:"8px 10px",fontFamily:"'JetBrains Mono',monospace",color:C.orange,fontWeight:700 }}>{ex.weight}kg</td>
                    <td style={{ padding:"8px 10px" }}><span style={badgeSt(stageCol(ex.stage))}>{ex.stage}</span></td>
                    <td style={{ padding:"8px 10px",fontFamily:"'JetBrains Mono',monospace",fontSize:12,color:C.muted }}>{ex.tier!==3?`${rx.sets}×${rx.reps}`:"3×15 AMRAP"}</td>
                    <td style={{ padding:"8px 10px",fontSize:12,color:C.muted }}>{nfn||"—"}</td>
                    <td style={{ padding:"8px 10px",color:C.muted }}>{ex.totalSessions}</td>
                  </tr>
                );
              })}
              {(state.customExercises||[]).map(ce=>{
                const ex  = exerciseStates[ce.id];
                if (!ex) return null;
                const rx  = STAGE_RX[ex.stage]||{};
                const nfn = nextFailNote(ex);
                return (
                  <tr key={ce.id} style={{ borderBottom:"1px solid rgba(255,255,255,0.03)" }}>
                    <td style={{ padding:"8px 10px",fontWeight:500 }}>{ce.name}</td>
                    <td style={{ padding:"8px 10px" }}><span style={badgeSt(tierCol(ce.tier))}>T{ce.tier}</span></td>
                    <td style={{ padding:"8px 10px",fontFamily:"'JetBrains Mono',monospace",color:C.orange,fontWeight:700 }}>{ex.weight}kg</td>
                    <td style={{ padding:"8px 10px" }}><span style={badgeSt(stageCol(ex.stage))}>{ex.stage}</span></td>
                    <td style={{ padding:"8px 10px",fontFamily:"'JetBrains Mono',monospace",fontSize:12,color:C.muted }}>{ce.tier!==3?`${rx.sets}×${rx.reps}`:"3×15 AMRAP"}</td>
                    <td style={{ padding:"8px 10px",fontSize:12,color:C.muted }}>{nfn||"—"}</td>
                    <td style={{ padding:"8px 10px",color:C.muted }}>{ex.totalSessions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent sessions */}
      {recent.length>0 && (
        <div style={cardSt}>
          <div style={{ fontSize:13,fontWeight:700,marginBottom:14 }}>Recent Sessions</div>
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            {recent.map(s=>{
              const logs=Object.values(s.logs||{}).filter(l=>l.weight!=null);
              const pass=logs.filter(l=>l.success).length;
              return (
                <div key={s.id} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:"rgba(255,255,255,0.02)",borderRadius:8 }}>
                  <div><span style={{ fontWeight:600,fontSize:14 }}>{getDayName(s.day, state)}</span><span style={{ fontSize:12,color:C.muted,marginLeft:10 }}>{fmtD(s.date)}</span></div>
                  <div style={{ fontSize:12 }}><span style={{ color:C.success,fontWeight:700 }}>{pass}</span><span style={{ color:C.muted }}>/{logs.length} ✓</span></div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── LOG WORKOUT ─────────────────────────────────────────────────────────────
function LogWorkout({ state, dispatch, onDone }) {
  const { currentDay, exerciseStates } = state;
  const [day,  setDay]  = useState(currentDay);
  const [logs, setLogs] = useState({});

  // Re-prefill when day OR exerciseStates change (stage/weight updates after logging)
  useEffect(() => {
    const pre = {};
    PROGRAM[day].forEach(({ key }) => {
      const ex = exerciseStates[key];
      const rx = STAGE_RX[ex.stage] || { sets:3, reps:15 };
      pre[key] = { weight:ex.weight, sets:rx.sets, reps:rx.reps, success:true, notes:"", manualStage:null, hit25plus:false };
    });
    (state.customExercises||[]).filter(ce=>ce.days?.includes(day)).forEach(ce => {
      const ex = state.exerciseStates[ce.id] || { stage: ce.tier===1?"5×3+":ce.tier===2?"3×10":T3_STAGE, weight:20 };
      const rx = STAGE_RX[ex.stage] || { sets:3, reps:15 };
      pre[ce.id] = { weight:ex.weight, sets:rx.sets, reps:rx.reps, success:true, notes:"", manualStage:null, hit25plus:false };
    });
    setLogs(pre);
  }, [day, exerciseStates]);

  const upd         = (key,field,val) => setLogs(p=>({...p,[key]:{...p[key],[field]:val}}));
  const changeStage = (key, newStage) => {
    const rx = STAGE_RX[newStage] || {};
    setLogs(p=>({...p,[key]:{...p[key], manualStage:newStage, sets:rx.sets, reps:rx.reps}}));
  };
  const submit = () => {
    dispatch({ type:"LOG_SESSION", payload:{ day, logs, date:new Date().toISOString() } });
    window.scrollTo({ top: 0, behavior: "smooth" });
    onDone();
  };

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:20 }}>
      <div style={{ display:"flex",gap:8,flexWrap:"wrap",alignItems:"center" }}>
        <span style={{ color:C.muted,fontSize:13 }}>Logging:</span>
        {[1,2,3,4].map(d=>(
          <button key={d} onClick={()=>setDay(d)} style={{ ...btnSt(true),background:d===day?C.orange:"transparent",color:d===day?"#fff":C.muted,border:`1px solid ${d===day?C.orange:C.border}` }}>
            {getDayName(d, state)}
          </button>
        ))}
      </div>

      {PROGRAM[day].filter(e => !(state.removedExercises?.[day]||[]).includes(e.key)).map(({ key,name,tier })=>{
        const ex         = exerciseStates[key];
        const log        = logs[key]||{};
        const activeStage = log.manualStage || ex.stage;
        const rx         = STAGE_RX[activeStage]||{};
        const isAMRAP    = activeStage.includes("+");
        const rm         = log.weight&&log.reps&&log.success ? epley(log.weight,log.reps) : 0;
        const nfn        = nextFailNote({ ...ex, stage: activeStage });
        const stageNum   = ex.tier===1 ? T1_STAGES.indexOf(activeStage)+1 : ex.tier===2 ? T2_STAGES.indexOf(activeStage)+1 : null;

        return (
          <div key={key} style={{ ...cardSt,borderLeft:`4px solid ${tierCol(tier)}` }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10,flexWrap:"wrap",gap:8 }}>
              <div>
                <div style={{ fontSize:10,color:tierCol(tier),fontWeight:700,textTransform:"uppercase",marginBottom:3 }}>Tier {tier}</div>
                <div style={{ fontSize:18,fontWeight:700 }}>{name}</div>
                {stageNum != null && (
                  <div style={{ fontSize:12,color:stageCol(activeStage),fontWeight:600,marginTop:3 }}>
                    Stage {stageNum} of 3 <span style={{ color:C.muted,fontWeight:400 }}>· {activeStage}</span>
                  </div>
                )}
                {ex.tier===3 && <div style={{ fontSize:12,color:tierCol(3),fontWeight:600,marginTop:3 }}>Accessory · {T3_STAGE}</div>}
              </div>
              <span style={badgeSt(stageCol(activeStage))}>{activeStage}</span>
            </div>

            {/* Stage selector (T1/T2 only) */}
            {ex.tier !== 3 && (
              <div style={{ display:"flex",gap:6,flexWrap:"wrap",marginBottom:12 }}>
                {(ex.tier===1?T1_STAGES:T2_STAGES).map((s,i)=>(
                  <button key={s} onClick={()=>changeStage(key,s)} style={{ padding:"5px 12px",borderRadius:6,cursor:"pointer",fontWeight:600,fontSize:12,transition:"all 0.15s",border:`2px solid ${activeStage===s?stageCol(s):"rgba(255,255,255,0.08)"}`,background:activeStage===s?`${stageCol(s)}20`:"transparent",color:activeStage===s?stageCol(s):C.muted }}>
                    Stage {i+1}: {s}
                  </button>
                ))}
              </div>
            )}

            <div style={{ background:"rgba(255,92,0,0.06)",border:"1px solid rgba(255,92,0,0.15)",borderRadius:8,padding:"10px 14px",marginBottom:14 }}>
              <div style={{ fontSize:13,color:C.orange,marginBottom:isAMRAP?4:0 }}>
                📋 Prescribed: <strong>{rx.sets}×{rx.reps}{isAMRAP?"+":" reps"}</strong> @ <strong>{ex.weight} kg</strong>
              </div>
              {isAMRAP && <div style={{ fontSize:12,color:C.muted }}>"+" = last set is AMRAP (stop 1–2 reps before failure){tier===3?" · Hit 25+ reps to auto-advance weight +2.5 kg next session":""}</div>}
              {nfn && tier!==3 && <div style={{ fontSize:12,color:C.warn,marginTop:4 }}>If failed → {nfn}</div>}
            </div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(110px,1fr))",gap:12,marginBottom:14 }}>
              {[["Weight (kg)","weight",0.5],["Sets","sets",1],["Reps","reps",1]].map(([lbl,field,step])=>(
                <div key={field}>
                  <span style={lblSt}>{lbl}</span>
                  <input type="number" step={step} min={0} style={inpSt} value={log[field]||""} onChange={e=>upd(key,field,parseFloat(e.target.value)||0)} />
                </div>
              ))}
            </div>
            {tier === 3 ? (
              <button onClick={()=>upd(key,"hit25plus",!log.hit25plus)} style={{ width:"100%",padding:"12px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:14,transition:"all 0.15s",marginBottom:14,border:`2px solid ${log.hit25plus?"rgba(168,85,247,0.55)":"rgba(255,255,255,0.1)"}`,background:log.hit25plus?"rgba(168,85,247,0.12)":"transparent",color:log.hit25plus?C.purple:C.muted }}>
                {log.hit25plus ? "✓ 25+ last set — weight advances +2.5 kg next session" : "25+ last set?"}
              </button>
            ) : (
              <div style={{ display:"flex",gap:10,marginBottom:14 }}>
                {[true,false].map(suc=>(
                  <button key={String(suc)} onClick={()=>upd(key,"success",suc)} style={{ flex:1,padding:"11px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:14,transition:"all 0.15s",border:`2px solid ${log.success===suc?(suc?C.success:C.danger):"rgba(255,255,255,0.08)"}`,background:log.success===suc?(suc?"rgba(34,197,94,0.1)":"rgba(239,68,68,0.1)"):"transparent",color:log.success===suc?(suc?C.success:C.danger):C.muted }}>
                    {suc?"✓ Success":"✗ Failed"}
                  </button>
                ))}
              </div>
            )}
            {tier !== 3 && log.success===false && nfn && (
              <div style={{ background:"rgba(239,68,68,0.07)",border:"1px solid rgba(239,68,68,0.2)",borderRadius:8,padding:"8px 14px",marginBottom:14,fontSize:13,color:C.danger }}>
                ⚠ Next session for this lift: <strong>{nfn}</strong>
              </div>
            )}
            <div style={{ marginBottom:rm>0?12:0 }}>
              <span style={lblSt}>Notes (optional)</span>
              <input style={inpSt} placeholder="RPE, form cues, reason for failure…" value={log.notes||""} onChange={e=>upd(key,"notes",e.target.value)} />
            </div>
            {rm>0 && <div style={{ fontSize:12,color:C.warn }}>Est. 1RM: <strong>{rm} kg</strong></div>}
          </div>
        );
      })}

      {/* Custom exercises for this day */}
      {(state.customExercises||[]).filter(ce=>ce.days?.includes(day)).map(ce => {
        const ex          = state.exerciseStates[ce.id] || { stage: ce.tier===1?"5×3+":ce.tier===2?"3×10":T3_STAGE, weight:20, tier:ce.tier };
        const log         = logs[ce.id]||{};
        const activeStage = log.manualStage || ex.stage;
        const rx          = STAGE_RX[activeStage]||{};
        const isAMRAP     = activeStage.includes("+");
        const rm          = log.weight&&log.reps&&log.success ? epley(log.weight,log.reps) : 0;
        const nfn         = nextFailNote({ ...ex, stage: activeStage });
        const stageNum    = ce.tier===1 ? T1_STAGES.indexOf(activeStage)+1 : ce.tier===2 ? T2_STAGES.indexOf(activeStage)+1 : null;
        return (
          <div key={ce.id} style={{ ...cardSt,borderLeft:`4px solid ${tierCol(ce.tier)}`,borderTop:`1px solid rgba(255,255,255,0.12)` }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10,flexWrap:"wrap",gap:8 }}>
              <div>
                <div style={{ fontSize:10,color:tierCol(ce.tier),fontWeight:700,textTransform:"uppercase",marginBottom:3 }}>Tier {ce.tier} · Custom</div>
                <div style={{ fontSize:18,fontWeight:700 }}>{ce.name}</div>
                {stageNum != null && <div style={{ fontSize:12,color:stageCol(activeStage),fontWeight:600,marginTop:3 }}>Stage {stageNum} of 3 <span style={{ color:C.muted,fontWeight:400 }}>· {activeStage}</span></div>}
                {ce.tier===3 && <div style={{ fontSize:12,color:tierCol(3),fontWeight:600,marginTop:3 }}>Accessory · {T3_STAGE}</div>}
              </div>
              <span style={badgeSt(stageCol(activeStage))}>{activeStage}</span>
            </div>

            {ce.tier !== 3 && (
              <div style={{ display:"flex",gap:6,flexWrap:"wrap",marginBottom:12 }}>
                {(ce.tier===1?T1_STAGES:T2_STAGES).map((s,i)=>(
                  <button key={s} onClick={()=>changeStage(ce.id,s)} style={{ padding:"5px 12px",borderRadius:6,cursor:"pointer",fontWeight:600,fontSize:12,transition:"all 0.15s",border:`2px solid ${activeStage===s?stageCol(s):"rgba(255,255,255,0.08)"}`,background:activeStage===s?`${stageCol(s)}20`:"transparent",color:activeStage===s?stageCol(s):C.muted }}>
                    Stage {i+1}: {s}
                  </button>
                ))}
              </div>
            )}

            <div style={{ background:"rgba(255,92,0,0.06)",border:"1px solid rgba(255,92,0,0.15)",borderRadius:8,padding:"10px 14px",marginBottom:14,fontSize:13,color:C.orange }}>
              📋 Prescribed: <strong>{rx.sets}×{rx.reps}{isAMRAP?"+":" reps"}</strong> @ <strong>{ex.weight} kg</strong>
              {nfn && <div style={{ fontSize:12,color:C.warn,marginTop:4 }}>If failed → {nfn}</div>}
            </div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(110px,1fr))",gap:12,marginBottom:14 }}>
              {[["Weight (kg)","weight",0.5],["Sets","sets",1],["Reps","reps",1]].map(([lbl,field,step])=>(
                <div key={field}>
                  <span style={lblSt}>{lbl}</span>
                  <input type="number" step={step} min={0} style={inpSt} value={log[field]||""} onChange={e=>upd(ce.id,field,parseFloat(e.target.value)||0)} />
                </div>
              ))}
            </div>
            {ce.tier === 3 ? (
              <button onClick={()=>upd(ce.id,"hit25plus",!log.hit25plus)} style={{ width:"100%",padding:"12px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:14,transition:"all 0.15s",marginBottom:14,border:`2px solid ${log.hit25plus?"rgba(168,85,247,0.55)":"rgba(255,255,255,0.1)"}`,background:log.hit25plus?"rgba(168,85,247,0.12)":"transparent",color:log.hit25plus?C.purple:C.muted }}>
                {log.hit25plus ? "✓ 25+ last set — weight advances +2.5 kg next session" : "25+ last set?"}
              </button>
            ) : (
              <div style={{ display:"flex",gap:10,marginBottom:14 }}>
                {[true,false].map(suc=>(
                  <button key={String(suc)} onClick={()=>upd(ce.id,"success",suc)} style={{ flex:1,padding:"11px",borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:14,transition:"all 0.15s",border:`2px solid ${log.success===suc?(suc?C.success:C.danger):"rgba(255,255,255,0.08)"}`,background:log.success===suc?(suc?"rgba(34,197,94,0.1)":"rgba(239,68,68,0.1)"):"transparent",color:log.success===suc?(suc?C.success:C.danger):C.muted }}>
                    {suc?"✓ Success":"✗ Failed"}
                  </button>
                ))}
              </div>
            )}
            <div style={{ marginBottom:rm>0?12:0 }}>
              <span style={lblSt}>Notes (optional)</span>
              <input style={inpSt} placeholder="Notes…" value={log.notes||""} onChange={e=>upd(ce.id,"notes",e.target.value)} />
            </div>
            {rm>0 && <div style={{ fontSize:12,color:C.warn }}>Est. 1RM: <strong>{rm} kg</strong></div>}
          </div>
        );
      })}

      <button style={{ ...btnSt(),background:C.orange,color:"#fff",padding:"16px",fontSize:16,borderRadius:10,boxShadow:"0 0 20px rgba(255,92,0,0.25)" }} onClick={submit}>
        ✓ Log Session — {getDayName(day, state)}
      </button>
    </div>
  );
}

// ─── HISTORY ─────────────────────────────────────────────────────────────────
function History({ state, dispatch }) {
  const [editing,       setEditing]       = useState(null);
  const [draft,         setDraft]         = useState({});
  const [pendingDelete, setPendingDelete] = useState(null);   // id awaiting confirm

  const startEdit  = (s) => { setEditing(s.id); setDraft({ date: new Date(s.date).toISOString().split("T")[0], logs: JSON.parse(JSON.stringify(s.logs || {})) }); };
  const cancelEdit = () => { setEditing(null); setDraft({}); };
  const saveEdit   = (id) => { dispatch({ type:"EDIT_SESSION", id, patch:{ date: new Date(draft.date).toISOString(), logs: draft.logs } }); setEditing(null); setDraft({}); };
  const updDraft   = (key, field, val) => setDraft(p => ({ ...p, logs: { ...p.logs, [key]: { ...p.logs[key], [field]: val } } }));

  const handleDelete = (id) => {
    if (pendingDelete === id) { dispatch({ type:"DEL_SESSION", id }); setPendingDelete(null); }
    else { setPendingDelete(id); setTimeout(() => setPendingDelete(p => p === id ? null : p), 3000); }
  };

  const sorted = [...state.sessions].sort((a, b) => new Date(b.date) - new Date(a.date));

  if (!state.sessions.length) return (
    <div style={{ ...cardSt,textAlign:"center",padding:56 }}>
      <div style={{ fontSize:42,marginBottom:12 }}>📋</div>
      <div style={{ fontSize:18,fontWeight:700 }}>No sessions yet</div>
      <div style={{ color:C.muted,marginTop:8 }}>Log your first workout to see history here</div>
    </div>
  );

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:16 }}>
      <div style={{ fontSize:13,color:C.muted }}>{state.sessions.length} sessions recorded</div>
      {sorted.map(s => {
        const isEditing = editing === s.id;
        const entries   = Object.entries(s.logs || {});

        if (isEditing) {
          return (
            <div key={s.id} style={{ ...cardSt, border:`1px solid rgba(255,92,0,0.35)` }}>
              {/* Edit header */}
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16,flexWrap:"wrap",gap:8 }}>
                <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:16,color:C.orange }}>Editing — {getDayName(s.day, state)}</div>
                <div style={{ display:"flex",gap:8 }}>
                  <button style={{ ...btnSt(true),background:C.success,color:"#fff" }} onClick={()=>saveEdit(s.id)}>Save</button>
                  <button style={{ ...btnSt(true),background:"transparent",color:C.muted,border:`1px solid ${C.border}` }} onClick={cancelEdit}>Cancel</button>
                </div>
              </div>

              {/* Date */}
              <div style={{ marginBottom:16 }}>
                <span style={lblSt}>Date</span>
                <input type="date" style={{ ...inpSt, width:"auto" }} value={draft.date}
                  onChange={e => setDraft(p=>({...p, date:e.target.value}))} />
              </div>

              {/* Exercise rows */}
              <div style={{ display:"flex",flexDirection:"column",gap:12 }}>
                {entries.map(([key, log]) => {
                  if (log?.weight == null) return null;
                  const ex   = PROGRAM[s.day]?.find(e=>e.key===key);
                  const ce   = (state.customExercises||[]).find(c=>c.id===key);
                  const exState = state.exerciseStates[key];
                  const dlog = draft.logs[key] || log;
                  const dTier = ex?.tier || ce?.tier || 3;
                  const dStages = dTier===1?T1_STAGES:dTier===2?T2_STAGES:null;
                  return (
                    <div key={key} style={{ background:C.card2,borderRadius:8,padding:12 }}>
                      <div style={{ fontSize:12,fontWeight:600,marginBottom:10,color:tierCol(dTier) }}>{ex?.name || ce?.name || key}</div>
                      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:10,marginBottom:10 }}>
                        {[["Weight (kg)","weight",0.5],["Sets","sets",1],["Reps","reps",1]].map(([lbl,field,step])=>(
                          <div key={field}>
                            <span style={lblSt}>{lbl}</span>
                            <input type="number" step={step} min={0} style={inpSt} value={dlog[field]||""}
                              onChange={e=>updDraft(key,field,parseFloat(e.target.value)||0)} />
                          </div>
                        ))}
                      </div>
                      {dStages && (
                        <div style={{ marginBottom:10 }}>
                          <span style={lblSt}>Stage</span>
                          <div style={{ display:"flex",gap:6,flexWrap:"wrap" }}>
                            {dStages.map((st,i)=>{
                              const cur = dlog.manualStage || (exState?.stage) || dStages[0];
                              return (
                                <button key={st} onClick={()=>updDraft(key,"manualStage",st)} style={{ padding:"4px 10px",borderRadius:6,cursor:"pointer",fontWeight:600,fontSize:11,transition:"all 0.15s",border:`2px solid ${cur===st?stageCol(st):"rgba(255,255,255,0.08)"}`,background:cur===st?`${stageCol(st)}20`:"transparent",color:cur===st?stageCol(st):C.muted }}>
                                  S{i+1}: {st}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div style={{ display:"flex",gap:8,marginBottom:8 }}>
                        {[true,false].map(suc=>(
                          <button key={String(suc)} onClick={()=>updDraft(key,"success",suc)} style={{ flex:1,padding:"8px",borderRadius:7,cursor:"pointer",fontWeight:700,fontSize:13,transition:"all 0.15s",border:`2px solid ${dlog.success===suc?(suc?C.success:C.danger):"rgba(255,255,255,0.08)"}`,background:dlog.success===suc?(suc?"rgba(34,197,94,0.1)":"rgba(239,68,68,0.1)"):"transparent",color:dlog.success===suc?(suc?C.success:C.danger):C.muted }}>
                            {suc?"✓ Success":"✗ Failed"}
                          </button>
                        ))}
                      </div>
                      <div>
                        <span style={lblSt}>Notes</span>
                        <input style={inpSt} placeholder="Notes…" value={dlog.notes||""}
                          onChange={e=>updDraft(key,"notes",e.target.value)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        // Read-only view
        return (
          <div key={s.id} style={cardSt}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12,flexWrap:"wrap",gap:8 }}>
              <div>
                <span style={{ fontFamily:"'Russo One',sans-serif",fontSize:16 }}>{getDayName(s.day, state)}</span>
                <span style={{ fontSize:12,color:C.muted,marginLeft:10 }}>{fmtD(s.date)}</span>
              </div>
              <div style={{ display:"flex",gap:8 }}>
                <button style={{ ...btnSt(true),background:"transparent",color:C.blue,border:`1px solid rgba(68,136,255,0.35)` }}
                  onClick={()=>startEdit(s)}>Edit</button>
                <button
                  style={{ ...btnSt(true), background: pendingDelete===s.id?"rgba(239,68,68,0.15)":"transparent", color:C.danger, border:`1px solid ${pendingDelete===s.id?"rgba(239,68,68,0.6)":"rgba(239,68,68,0.3)"}`, transition:"all 0.2s" }}
                  onClick={()=>handleDelete(s.id)}
                >{pendingDelete===s.id?"Confirm?" : "Delete"}</button>
              </div>
            </div>
            <div style={{ display:"flex",flexDirection:"column",gap:5 }}>
              {entries.map(([key,log])=>{
                if(log?.weight==null)return null;
                const ex=PROGRAM[s.day]?.find(e=>e.key===key);
                const ce=(state.customExercises||[]).find(c=>c.id===key);
                return (
                  <div key={key} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 10px",background:"rgba(255,255,255,0.02)",borderRadius:6 }}>
                    <span style={{ fontSize:13,fontWeight:500 }}>{ex?.name || ce?.name || key}</span>
                    <div style={{ display:"flex",gap:14,alignItems:"center" }}>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace",fontSize:13 }}>{log.weight}kg × {log.reps}</span>
                      <span style={{ color:log.success?C.success:C.danger,fontWeight:700 }}>{log.success?"✓":"✗"}</span>
                      {log.notes&&<span style={{ fontSize:11,color:C.muted,maxWidth:140,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }} title={log.notes}>{log.notes}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── MUSCLE GROUP ANALYTICS ──────────────────────────────────────────────────
function MuscleGroupAnalytics({ state }) {
  const [win, setWin] = useState(30);                 // window measured in DAYS
  const [openMuscle, setOpenMuscle] = useState(null);
  const { sessions, customExercises, removedExercises } = state;

  const cutoff = Date.now() - win * 86400000;
  const recent = sessions.filter(s => new Date(s.date).getTime() >= cutoff);

  // Frequency per muscle within the window, plus which exercises trained it.
  const freq = {}, lastDate = {}, muscleExercises = {};
  const addContribution = (muscle, exName, role) => {
    if (!muscleExercises[muscle]) muscleExercises[muscle] = {};
    const cur = muscleExercises[muscle][exName] || { count: 0, role };
    cur.count += 1;
    if (role === 'primary') cur.role = 'primary';     // primary wins if both ever apply
    muscleExercises[muscle][exName] = cur;
  };
  recent.forEach(s => {
    const { primary, secondary } = getSessionMuscles(s, customExercises, removedExercises);
    new Set([...primary, ...secondary]).forEach(m => { freq[m] = (freq[m] || 0) + 1; });
    PROGRAM[s.day]?.forEach(({ key, name }) => {
      const log = s.logs?.[key];
      if (!log?.weight) return;
      if ((removedExercises?.[s.day] || []).includes(key)) return;
      const em = EXERCISE_MUSCLES[key];
      if (!em) return;
      em.primary.forEach(mus => addContribution(mus, name, 'primary'));
      em.secondary.forEach(mus => addContribution(mus, name, 'secondary'));
    });
    (customExercises || []).filter(ce => ce.days?.includes(s.day)).forEach(ce => {
      const log = s.logs?.[ce.id];
      if (!log?.weight) return;
      (ce.muscles?.primary || []).forEach(mus => addContribution(mus, ce.name, 'primary'));
      (ce.muscles?.secondary || []).forEach(mus => addContribution(mus, ce.name, 'secondary'));
    });
  });

  [...sessions].reverse().forEach(s => {
    const { primary, secondary } = getSessionMuscles(s, customExercises, removedExercises);
    [...primary, ...secondary].forEach(m => { if (!lastDate[m]) lastDate[m] = s.date; });
  });

  const catFreq = { Push:0, Pull:0, Legs:0, Core:0 };
  Object.entries(freq).forEach(([m,c]) => { const cat = MUSCLE_CATEGORY[m]; if (cat) catFreq[cat] += c; });
  const catTotal  = Object.values(catFreq).reduce((a,b)=>a+b,0);
  const sorted    = Object.entries(freq).sort((a,b)=>b[1]-a[1]);
  const maxFreq   = sorted[0]?.[1] || 1;
  const daysSince = iso => iso ? Math.floor((Date.now()-new Date(iso))/86400000) : null;
  const untrained = MUSCLE_GROUPS.filter(m => !freq[m]);
  const roleColor = role => role === 'primary' ? C.orange : C.muted;
  const anyInWindow = recent.some(s => { const { primary, secondary } = getSessionMuscles(s, customExercises, removedExercises); return primary.length || secondary.length; });

  if (!sessions.length) return (
    <div style={{ ...cardSt, textAlign:'center', padding:56 }}>
      <div style={{ fontSize:42, marginBottom:12 }}>💪</div>
      <div style={{ fontSize:18, fontWeight:700 }}>No data yet</div>
      <div style={{ color:C.muted, marginTop:8 }}>Log sessions to see muscle analysis</div>
    </div>
  );

  const renderMuscleRow = (muscle, cnt, dimmed) => {
    const col    = CATEGORY_COLOR[MUSCLE_CATEGORY[muscle]] || C.muted;
    const ds     = daysSince(lastDate[muscle]);
    const exList = Object.entries(muscleExercises[muscle] || {}).sort((a,b)=>b[1].count-a[1].count);
    const open   = openMuscle === muscle;
    const clickable = cnt > 0;
    return (
      <div key={muscle} style={{ opacity: dimmed ? 0.35 : 1 }}>
        <div
          onClick={clickable ? () => setOpenMuscle(open ? null : muscle) : undefined}
          style={{ display:'flex', justifyContent:'space-between', marginBottom:4, fontSize:12, cursor: clickable ? 'pointer' : 'default', userSelect:'none' }}
        >
          <div style={{ display:'flex', alignItems:'center', gap:7 }}>
            {clickable && <span style={{ color:C.muted, fontSize:9, transform: open ? 'rotate(90deg)' : 'none', transition:'transform 0.15s', display:'inline-block' }}>▶</span>}
            <span style={{ fontWeight:600 }}>{muscle}</span>
            <span style={{ ...badgeSt(col), fontSize:10, padding:'2px 7px' }}>{MUSCLE_CATEGORY[muscle]}</span>
          </div>
          <span style={{ fontFamily:"'JetBrains Mono',monospace", color:C.muted }}>
            {cnt}× {ds!==null ? `· ${ds}d` : (cnt===0 ? '· never' : '')}
          </span>
        </div>
        <div style={{ height:6, background:'rgba(255,255,255,0.05)', borderRadius:4 }}>
          {cnt>0 && <div style={{ height:'100%', width:`${(cnt/maxFreq)*100}%`, background:col, borderRadius:4, transition:'width 0.4s' }} />}
        </div>
        {open && exList.length>0 && (
          <div style={{ marginTop:8, marginBottom:4, padding:'8px 12px', background:'rgba(255,255,255,0.03)', borderRadius:8, display:'flex', flexDirection:'column', gap:5 }}>
            <div style={{ fontSize:10, color:C.muted, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:2 }}>Trained by</div>
            {exList.map(([exName, info]) => (
              <div key={exName} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', fontSize:12 }}>
                <span style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <span style={{ width:6, height:6, borderRadius:'50%', background:roleColor(info.role), flexShrink:0 }} />
                  <span style={{ fontWeight:500 }}>{exName}</span>
                  <span style={{ color:C.muted, fontSize:10 }}>{info.role}</span>
                </span>
                <span style={{ fontFamily:"'JetBrains Mono',monospace", color:C.muted }}>{info.count}×</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {/* Window selector */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:10 }}>
        <div style={{ fontSize:15, fontWeight:700 }}>Muscle Analysis</div>
        <div style={{ display:'flex', gap:6 }}>
          {[7,14,30].map(n=>(
            <button key={n} onClick={()=>setWin(n)} style={{ ...btnSt(true), background:win===n?C.orange:'transparent', color:win===n?'#fff':C.muted, border:`1px solid ${win===n?C.orange:C.border}` }}>
              Last {n} days
            </button>
          ))}
        </div>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))', gap:20, alignItems:'start' }}>
        {/* Stats column */}
        <div style={{ display:'flex', flexDirection:'column', gap:16 }}>

          {/* Category balance */}
          <div style={cardSt}>
            <div style={{ fontSize:12, color:C.muted, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:10 }}>Balance</div>
            {catTotal > 0 ? (
              <>
                <div style={{ display:'flex', height:20, borderRadius:6, overflow:'hidden', gap:2, marginBottom:10 }}>
                  {Object.entries(catFreq).filter(([,v])=>v>0).map(([cat,cnt])=>(
                    <div key={cat} title={`${cat}: ${Math.round(cnt/catTotal*100)}%`}
                      style={{ flex:cnt, background:CATEGORY_COLOR[cat] }} />
                  ))}
                </div>
                <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
                  {Object.entries(catFreq).map(([cat,cnt])=>(
                    <div key={cat} style={{ display:'flex', alignItems:'center', gap:6, fontSize:13 }}>
                      <div style={{ width:10, height:10, borderRadius:2, background:CATEGORY_COLOR[cat] }} />
                      <span style={{ color:C.muted }}>{cat}</span>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace", fontWeight:700, color:CATEGORY_COLOR[cat] }}>
                        {Math.round(cnt/catTotal*100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : <div style={{ color:C.muted, fontSize:13 }}>No data</div>}
          </div>

          {/* Per-muscle bars */}
          <div style={cardSt}>
            <div style={{ fontSize:12, color:C.muted, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:6 }}>
              Frequency by muscle
            </div>
            <div style={{ fontSize:11, color:C.muted, marginBottom:12 }}>Tap a trained muscle to see which exercises worked it.</div>
            <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
              {sorted.map(([muscle,cnt]) => renderMuscleRow(muscle, cnt, false))}
              {untrained.map(m => renderMuscleRow(m, 0, true))}
            </div>
            {untrained.length>0 && (
              <div style={{ marginTop:14, padding:'10px 14px', background:'rgba(239,68,68,0.07)', border:'1px solid rgba(239,68,68,0.2)', borderRadius:8, fontSize:12 }}>
                <span style={{ color:C.danger, fontWeight:700 }}>Untrained: </span>
                <span style={{ color:C.muted }}>{untrained.join(', ')}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Per-session breakdown */}
      <div style={cardSt}>
        <div style={{ fontSize:12, color:C.muted, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>
          Muscles per session (last {win} days)
        </div>
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          {[...recent].reverse().map(s=>{
            const { primary, secondary } = getSessionMuscles(s, customExercises, removedExercises);
            if(!primary.length && !secondary.length) return null;
            return (
              <div key={s.id} style={{ padding:'10px 14px', background:'rgba(255,255,255,0.02)', borderRadius:8 }}>
                <div style={{ fontSize:12, color:C.muted, marginBottom:8 }}>
                  {getDayName(s.day, state)} · {fmtD(s.date)}
                </div>
                <div style={{ display:'flex', flexWrap:'wrap', gap:5 }}>
                  {primary.map(m=>(
                    <span key={m} style={{ ...badgeSt(CATEGORY_COLOR[MUSCLE_CATEGORY[m]]||C.muted), fontSize:11 }}>{m}</span>
                  ))}
                  {secondary.map(m=>(
                    <span key={m} style={{ padding:'2px 9px', borderRadius:20, fontSize:11, fontWeight:500, background:'rgba(255,255,255,0.05)', color:C.muted }}>{m}</span>
                  ))}
                </div>
              </div>
            );
          })}
          {!anyInWindow && <div style={{ color:C.muted, fontSize:13 }}>No sessions in the last {win} days.</div>}
        </div>
      </div>
    </div>
  );
}
// ─── ANALYTICS ───────────────────────────────────────────────────────────────
function Analytics({ state }) {
  const { sessions } = state;
  const liftData = key => sessions.filter(s=>s.logs?.[key]?.weight).map(s=>{ const l=s.logs[key]; return { date:fmtDS(s.date),weight:l.weight,est1RM:l.success?epley(l.weight,l.reps):null,vol:l.weight*(l.sets||1)*(l.reps||1),ok:l.success?1:0 }; });
  const rateData = sessions.map((s,i)=>{ const w=sessions.slice(Math.max(0,i-4),i+1); const tot=w.reduce((a,ss)=>a+Object.values(ss.logs||{}).filter(l=>l.weight!=null).length,0); const su=w.reduce((a,ss)=>a+Object.values(ss.logs||{}).filter(l=>l.success).length,0); return { date:fmtDS(s.date),rate:tot>0?Math.round((su/tot)*100):0 }; });

  if (!sessions.length) return (
    <div style={{ ...cardSt,textAlign:"center",padding:56 }}>
      <div style={{ fontSize:42,marginBottom:12 }}>📊</div>
      <div style={{ fontSize:18,fontWeight:700 }}>No data yet</div>
    </div>
  );

  const cP = { margin:{top:5,right:8,left:-10,bottom:0} };
  const ax = { tick:{fill:C.muted,fontSize:11},stroke:"rgba(255,255,255,0.05)" };
  const T1 = [{key:"squat_t1",label:"Squat (T1)",col:"#ff5c00"},{key:"bench_t1",label:"Bench (T1)",col:"#4488ff"},{key:"deadlift_t1",label:"Deadlift (T1)",col:"#22c55e"},{key:"ohp_t1",label:"OHP (T1)",col:"#a855f7"}];

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:24 }}>
      <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:16 }}>
        {T1.map(({key,label,col})=>{
          const data=liftData(key);
          return (
            <div key={key} style={cardSt}>
              <div style={{ fontSize:13,fontWeight:700,color:col,marginBottom:14 }}>{label}</div>
              {data.length<2 ? <div style={{ color:C.muted,fontSize:13,textAlign:"center",padding:"30px 0" }}>Need more sessions</div> : (
                <ResponsiveContainer width="100%" height={180}>
                  <ComposedChart data={data} {...cP}>
                    <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
                    <XAxis dataKey="date" {...ax} interval="preserveStartEnd" />
                    <YAxis {...ax} />
                    <Tooltip content={<CT/>} />
                    <Area type="monotone" dataKey="weight" stroke={col} fill={`${col}18`} strokeWidth={2.5} name="Weight" unit="kg" dot={false} />
                    <Line type="monotone" dataKey="est1RM" stroke={`${col}90`} strokeWidth={1.5} strokeDasharray="5 4" name="Est.1RM" unit="kg" dot={false} connectNulls={false} />
                    {data.map((d,i)=>d.ok===0&&<ReferenceLine key={i} x={d.date} stroke="rgba(239,68,68,0.35)" strokeWidth={1} />)}
                  </ComposedChart>
                </ResponsiveContainer>
              )}
              {data.length>=2&&<div style={{ display:"flex",gap:16,marginTop:8,fontSize:11,color:C.muted }}><span>▬ Weight</span><span style={{ opacity:.7 }}>- - Est.1RM</span><span style={{ color:"rgba(239,68,68,0.55)" }}>│ Fail</span></div>}
            </div>
          );
        })}
      </div>

      <div style={cardSt}>
        <div style={{ fontSize:13,fontWeight:700,marginBottom:14 }}>Tier 2 Progression</div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:16 }}>
          {[{k:"bench_t2",c:"#4488ff"},{k:"squat_t2",c:"#ff5c00"},{k:"deadlift_t2",c:"#22c55e"},{k:"ohp_t2",c:"#a855f7"}].map(({k,c})=>{
            const data=liftData(k); if(data.length<2)return null;
            return (<div key={k}><div style={{ fontSize:12,color:c,marginBottom:8,fontWeight:700 }}>{exLabel(k)} T2</div><ResponsiveContainer width="100%" height={110}><LineChart data={data} {...cP}><XAxis dataKey="date" {...ax} hide /><YAxis {...ax} width={38} /><Tooltip content={<CT/>}/><Line type="monotone" dataKey="weight" stroke={c} strokeWidth={2} dot={false} name="Weight" unit="kg"/></LineChart></ResponsiveContainer></div>);
          }).filter(Boolean)}
        </div>
      </div>

      {rateData.length>=3&&(
        <div style={cardSt}>
          <div style={{ fontSize:13,fontWeight:700,color:C.success,marginBottom:14 }}>Success Rate % (rolling 5 sessions)</div>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={rateData} {...cP}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="date" {...ax} interval="preserveStartEnd" />
              <YAxis domain={[0,100]} {...ax} />
              <Tooltip content={<CT/>} />
              <ReferenceLine y={80} stroke="rgba(34,197,94,0.3)" strokeDasharray="5 4" />
              <Area type="monotone" dataKey="rate" stroke={C.success} fill="rgba(34,197,94,0.1)" strokeWidth={2} name="Success Rate" unit="%" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// ─── DATA TAB ────────────────────────────────────────────────────────────────
function DataTab({ state, dispatch }) {
  const [importTxt, setImportTxt] = useState("");
  const [importErr, setImportErr] = useState("");
  const [pendingReset, setPendingReset] = useState(false);
  const fileRef = useRef();

  // Custom exercise form state
  const [newEx, setNewEx] = useState({ name:"", tier:3, days:[], startWeight:20, muscles:{ primary:[], secondary:[] } });
  const [newExErr, setNewExErr] = useState("");

  const toggleMuscle = (type, m) => setNewEx(p => {
    const cur = p.muscles[type]||[];
    return { ...p, muscles:{ ...p.muscles, [type]: cur.includes(m)?cur.filter(x=>x!==m):[...cur,m] } };
  });

  const expJSON = () => { const b=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}); const a=document.createElement("a"); a.href=URL.createObjectURL(b); a.download=`gzclp_${new Date().toISOString().split("T")[0]}.json`; a.click(); };
  const expCSV  = () => {
    const rows=[["Date","Day","Exercise","Tier","Weight_kg","Sets","Reps","Success","Est1RM","Notes"]];
    state.sessions.forEach(s=>{ PROGRAM[s.day]?.forEach(({key,name,tier})=>{ const l=s.logs?.[key]; if(!l?.weight)return; rows.push([new Date(s.date).toISOString().split("T")[0],s.day,name,tier,l.weight,l.sets,l.reps,l.success?1:0,epley(l.weight,l.reps),l.notes||""]); }); });
    const b=new Blob([rows.map(r=>r.join(",")).join("\n")],{type:"text/csv"}); const a=document.createElement("a"); a.href=URL.createObjectURL(b); a.download=`gzclp_${new Date().toISOString().split("T")[0]}.csv`; a.click();
  };
  const doImport = () => { try { dispatch({type:"IMPORT",data:JSON.parse(importTxt)}); setImportTxt(""); setImportErr(""); alert("Imported!"); } catch { setImportErr("Invalid JSON."); } };

  const toggleDay = (d) => setNewEx(p=>({ ...p, days: p.days.includes(d) ? p.days.filter(x=>x!==d) : [...p.days, d] }));
  const addCustomEx = () => {
    if (!newEx.name.trim()) { setNewExErr("Exercise name is required."); return; }
    if (!newEx.days.length) { setNewExErr("Select at least one training day."); return; }
    if (newEx.tier === 1) {
      for (const d of newEx.days) {
        const dayRemoved   = state.removedExercises?.[d] || [];
        const builtInT1    = PROGRAM[d].find(e => e.tier === 1);
        const builtInActive = builtInT1 && !dayRemoved.includes(builtInT1.key);
        const existCustomT1 = (state.customExercises||[]).find(ce => ce.tier===1 && ce.days?.includes(d));
        if (builtInActive || existCustomT1) {
          setNewExErr(`${getDayName(d,state)} already has a Tier 1 exercise. Remove it first before adding a new one.`);
          return;
        }
      }
    }
    dispatch({ type:"ADD_CUSTOM_EX", ex:{ id:`custom_${Date.now()}`, ...newEx, name:newEx.name.trim() } });
    setNewEx({ name:"", tier:3, days:[], startWeight:20, muscles:{ primary:[], secondary:[] } });
    setNewExErr("");
  };

  // Stage label helpers
  const t1StageLabel = s => ({ "5×3+":"Stage 1: 5×3+", "6×2+":"Stage 2: 6×2+", "10×1+":"Stage 3: 10×1+" }[s]||s);
  const t2StageLabel = s => ({ "3×10":"Stage 1: 3×10", "3×8":"Stage 2: 3×8", "3×6":"Stage 3: 3×6" }[s]||s);

  return (
    <div style={{ display:"flex",flexDirection:"column",gap:20 }}>

      {/* Export */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:14 }}>Export Data</div>
        <div style={{ display:"flex",gap:12,flexWrap:"wrap" }}>
          <button style={{ ...btnSt(),background:C.orange,color:"#fff" }} onClick={expJSON}>⬇ JSON Backup</button>
          <button style={{ ...btnSt(),background:C.card2,color:C.text,border:`1px solid ${C.border}` }} onClick={expCSV}>⬇ CSV Export</button>
        </div>
        <div style={{ marginTop:10,fontSize:12,color:C.muted }}>JSON preserves full progression history. CSV works with Excel / Google Sheets.</div>
      </div>

      {/* Import */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:14 }}>Import / Restore</div>
        <button style={{ ...btnSt(true),background:C.card2,border:`1px solid ${C.border}`,color:C.text,marginBottom:12 }} onClick={()=>fileRef.current?.click()}>📂 Load File</button>
        <input ref={fileRef} type="file" accept=".json" style={{ display:"none" }} onChange={e=>{ const f=e.target.files[0]; if(!f)return; const r=new FileReader(); r.onload=ev=>setImportTxt(ev.target.result); r.readAsText(f); }} />
        <span style={lblSt}>Or paste JSON:</span>
        <textarea style={{ ...inpSt,height:90,resize:"vertical" }} value={importTxt} onChange={e=>setImportTxt(e.target.value)} placeholder="Paste backup JSON…" />
        {importErr&&<div style={{ color:C.danger,fontSize:13,marginTop:6 }}>{importErr}</div>}
        <div style={{ display:"flex",gap:10,marginTop:12,flexWrap:"wrap" }}>
          <button style={{ ...btnSt(),background:C.orange,color:"#fff" }} onClick={doImport} disabled={!importTxt}>Import</button>
          <button
            style={{ ...btnSt(), color:C.danger, border:`1px solid ${pendingReset?"rgba(239,68,68,0.6)":"rgba(239,68,68,0.3)"}`, background:pendingReset?"rgba(239,68,68,0.15)":"transparent", transition:"all 0.2s" }}
            onClick={()=>{ if(pendingReset){dispatch({type:"RESET"});setPendingReset(false);} else {setPendingReset(true);setTimeout(()=>setPendingReset(false),3000);} }}
          >{pendingReset?"⚠ Confirm Reset?":"⚠ Reset All"}</button>
        </div>
      </div>

      {/* Override Weights & Stages */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:6 }}>Override Weights & Stages</div>
        <div style={{ fontSize:12,color:C.muted,marginBottom:14 }}>Manually correct weights or stages (e.g. after a deload).</div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(210px,1fr))",gap:14 }}>
          {/* Built-in exercises */}
          {ALL_KEYS.map(key=>{
            const ex     = state.exerciseStates[key];
            const stages = ex.tier===1?T1_STAGES:ex.tier===2?T2_STAGES:[T3_STAGE];
            const stageLabel = ex.tier===1?t1StageLabel:t2StageLabel;
            return (
              <div key={key} style={{ background:C.card2,borderRadius:8,padding:12 }}>
                <div style={{ fontSize:11,color:tierCol(ex.tier),fontWeight:700,textTransform:"uppercase",marginBottom:10 }}>{exLabel(key)} <span style={{ color:C.muted }}>T{ex.tier}</span></div>
                <div style={{ marginBottom:10 }}>
                  <span style={lblSt}>Weight (kg)</span>
                  <div style={{ display:"flex",gap:6 }}>
                    <input type="number" step="0.5" min={0} style={{ ...inpSt,flex:1 }} value={ex.weight}
                      onChange={e=>dispatch({type:"SET_WEIGHT",key,weight:parseFloat(e.target.value)||0})} />
                    <span style={{ fontSize:12,color:C.muted,alignSelf:"center" }}>kg</span>
                  </div>
                </div>
                {ex.tier!==3&&(
                  <div>
                    <span style={lblSt}>Stage</span>
                    <select style={{ ...inpSt,padding:"7px 10px" }} value={ex.stage} onChange={e=>dispatch({type:"SET_STAGE",key,stage:e.target.value})}>
                      {stages.map(s=><option key={s} value={s}>{stageLabel(s)}</option>)}
                    </select>
                  </div>
                )}
              </div>
            );
          })}
          {/* Custom exercises */}
          {(state.customExercises||[]).map(ce => {
            const ex     = state.exerciseStates[ce.id];
            if (!ex) return null;
            const stages = ce.tier===1?T1_STAGES:ce.tier===2?T2_STAGES:[T3_STAGE];
            const stageLabel = ce.tier===1?t1StageLabel:t2StageLabel;
            return (
              <div key={ce.id} style={{ background:C.card2,borderRadius:8,padding:12,border:`1px solid rgba(255,255,255,0.06)` }}>
                <div style={{ fontSize:11,color:tierCol(ce.tier),fontWeight:700,textTransform:"uppercase",marginBottom:10 }}>
                  {ce.name} <span style={{ color:C.muted }}>T{ce.tier}</span>
                </div>
                <div style={{ marginBottom:10 }}>
                  <span style={lblSt}>Weight (kg)</span>
                  <div style={{ display:"flex",gap:6 }}>
                    <input type="number" step="0.5" min={0} style={{ ...inpSt,flex:1 }} value={ex.weight}
                      onChange={e=>dispatch({type:"SET_WEIGHT",key:ce.id,weight:parseFloat(e.target.value)||0})} />
                    <span style={{ fontSize:12,color:C.muted,alignSelf:"center" }}>kg</span>
                  </div>
                </div>
                {ce.tier!==3&&(
                  <div>
                    <span style={lblSt}>Stage</span>
                    <select style={{ ...inpSt,padding:"7px 10px" }} value={ex.stage} onChange={e=>dispatch({type:"SET_STAGE",key:ce.id,stage:e.target.value})}>
                      {stages.map(s=><option key={s} value={s}>{stageLabel(s)}</option>)}
                    </select>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Manage Built-in Exercises Per Day */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:6 }}>Manage Exercises Per Day</div>
        <div style={{ fontSize:12,color:C.muted,marginBottom:16 }}>Remove or restore exercises on specific days. Built-in exercises can be restored; custom exercises are deleted when removed from their last day.</div>
        <div style={{ display:"flex",flexDirection:"column",gap:16 }}>
          {[1,2,3,4].map(d => {
            const dayRemoved  = state.removedExercises?.[d] || [];
            const dayCustoms  = (state.customExercises||[]).filter(ce => ce.days?.includes(d));
            return (
              <div key={d}>
                <div style={{ fontSize:12,fontWeight:700,color:C.orange,textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:8 }}>
                  {getDayName(d,state)} <span style={{ color:C.muted,fontWeight:400 }}>· Day {d}</span>
                </div>
                <div style={{ display:"flex",flexDirection:"column",gap:6 }}>
                  {/* Built-in exercises */}
                  {PROGRAM[d].map(({ key, name, tier }) => {
                    const isRemoved = dayRemoved.includes(key);
                    return (
                      <div key={key} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 12px",background:C.card2,borderRadius:7,opacity:isRemoved?0.45:1 }}>
                        <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                          <span style={badgeSt(tierCol(tier))}>T{tier}</span>
                          <span style={{ fontSize:13,fontWeight:500,textDecoration:isRemoved?"line-through":"none",color:isRemoved?C.muted:C.text }}>{name}</span>
                          {isRemoved && <span style={{ fontSize:11,color:C.danger }}>Removed</span>}
                        </div>
                        <button
                          style={{ ...btnSt(true), background:"transparent", color:isRemoved?C.success:C.danger, border:`1px solid ${isRemoved?"rgba(34,197,94,0.3)":"rgba(239,68,68,0.3)"}` }}
                          onClick={()=>dispatch({ type: isRemoved?"RESTORE_BUILTIN_EX":"REMOVE_BUILTIN_EX", day:d, key })}
                        >{isRemoved?"Restore":"Remove"}</button>
                      </div>
                    );
                  })}
                  {/* Custom exercises on this day */}
                  {dayCustoms.map(ce => (
                    <div key={ce.id} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 12px",background:C.card2,borderRadius:7,border:`1px solid rgba(255,255,255,0.06)` }}>
                      <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                        <span style={badgeSt(tierCol(ce.tier))}>T{ce.tier}</span>
                        <span style={{ fontSize:13,fontWeight:500 }}>{ce.name}</span>
                        <span style={{ fontSize:10,color:C.muted,fontStyle:"italic" }}>custom</span>
                      </div>
                      <button
                        style={{ ...btnSt(true), background:"transparent", color:C.danger, border:"1px solid rgba(239,68,68,0.3)" }}
                        onClick={()=>dispatch({ type:"REMOVE_CUSTOM_FROM_DAY", id:ce.id, day:d })}
                      >Remove</button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Exercises — add form only, no tracking list */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:6 }}>Add Custom Exercise</div>
        <div style={{ fontSize:12,color:C.muted,marginBottom:16 }}>New exercises appear in the Log tab and are managed in the sections above once added.</div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:12,marginBottom:12 }}>
          <div style={{ gridColumn:"1/-1" }}>
            <span style={lblSt}>Exercise Name</span>
            <input style={inpSt} placeholder="e.g. Hip Thrust" value={newEx.name} onChange={e=>setNewEx(p=>({...p,name:e.target.value}))} />
          </div>
          <div>
            <span style={lblSt}>Tier</span>
            <select style={{ ...inpSt,padding:"7px 10px" }} value={newEx.tier} onChange={e=>setNewEx(p=>({...p,tier:+e.target.value}))}>
              <option value={1}>Tier 1</option>
              <option value={2}>Tier 2</option>
              <option value={3}>Tier 3</option>
            </select>
          </div>
          <div>
            <span style={lblSt}>Starting Weight (kg)</span>
            <input type="number" step="0.5" min={0} style={inpSt} value={newEx.startWeight} onChange={e=>setNewEx(p=>({...p,startWeight:parseFloat(e.target.value)||0}))} />
          </div>
        </div>
        <div style={{ marginBottom:12 }}>
          <span style={lblSt}>Training Days</span>
          <div style={{ display:"flex",gap:8,flexWrap:"wrap" }}>
            {[1,2,3,4].map(d=>(
              <button key={d} onClick={()=>toggleDay(d)} style={{ ...btnSt(true), background:newEx.days.includes(d)?C.orange:"transparent", color:newEx.days.includes(d)?"#fff":C.muted, border:`1px solid ${newEx.days.includes(d)?C.orange:C.border}` }}>
                {getDayName(d,state)}
              </button>
            ))}
          </div>
        </div>
        {newExErr && <div style={{ color:C.danger,fontSize:13,marginBottom:10 }}>{newExErr}</div>}

        {/* Muscle group picker */}
        <div style={{ marginBottom:14 }}>
          <span style={lblSt}>Primary Muscles</span>
          <div style={{ display:"flex",flexWrap:"wrap",gap:6,marginBottom:10 }}>
            {MUSCLE_GROUPS.map(m=>{
              const col=CATEGORY_COLOR[MUSCLE_CATEGORY[m]]||C.muted;
              const sel=(newEx.muscles?.primary||[]).includes(m);
              return <button key={m} onClick={()=>toggleMuscle("primary",m)} style={{ padding:"4px 11px",borderRadius:20,cursor:"pointer",fontSize:12,fontWeight:600,border:`1.5px solid ${sel?col:"rgba(255,255,255,0.09)"}`,background:sel?`${col}22`:"transparent",color:sel?col:C.muted,transition:"all 0.15s" }}>{m}</button>;
            })}
          </div>
          <span style={lblSt}>Secondary Muscles</span>
          <div style={{ display:"flex",flexWrap:"wrap",gap:6 }}>
            {MUSCLE_GROUPS.map(m=>{
              const col=CATEGORY_COLOR[MUSCLE_CATEGORY[m]]||C.muted;
              const sel=(newEx.muscles?.secondary||[]).includes(m);
              return <button key={m} onClick={()=>toggleMuscle("secondary",m)} style={{ padding:"4px 11px",borderRadius:20,cursor:"pointer",fontSize:12,fontWeight:600,border:`1.5px solid ${sel?col:"rgba(255,255,255,0.09)"}`,background:sel?`${col}22`:"transparent",color:sel?col:C.muted,transition:"all 0.15s" }}>{m}</button>;
            })}
          </div>
        </div>

        <button style={{ ...btnSt(),background:C.orange,color:"#fff" }} onClick={addCustomEx}>+ Add Exercise</button>
      </div>

      {/* Stage Change History */}
      <div style={cardSt}>
        <div style={{ fontSize:15,fontWeight:700,marginBottom:14 }}>Stage Change History</div>
        {ALL_KEYS.some(k=>state.exerciseStates[k].stageChanges?.length>0) ? ALL_KEYS.map(key=>{
          const ex=state.exerciseStates[key]; if(!ex.stageChanges?.length)return null;
          return (
            <div key={key} style={{ marginBottom:16 }}>
              <div style={{ fontWeight:700,fontSize:12,color:tierCol(ex.tier),marginBottom:6,textTransform:"uppercase",letterSpacing:"0.06em" }}>{exLabel(key)} T{ex.tier}</div>
              {ex.stageChanges.map((c,i)=>(
                <div key={i} style={{ fontSize:12,padding:"5px 0",borderBottom:"1px solid rgba(255,255,255,0.04)",display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap" }}>
                  <span style={{ color:c.type==="reset"?C.danger:C.warn }}>{c.type==="reset"?"↺ RESET":"▼ Stage"}: {c.from} → {c.to}{c.type==="reset"&&` (${c.weight}kg → ${c.rw}kg)`}</span>
                  <span style={{ color:C.muted }}>{fmtD(c.date)}</span>
                </div>
              ))}
            </div>
          );
        }) : <div style={{ color:C.muted,fontSize:13 }}>No stage changes yet — keep grinding! 🔥</div>}
      </div>
    </div>
  );
}

// ─── APP ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [state, dispatch] = usePersist();
  const [tab,   setTab]   = useState("dashboard");

  useEffect(() => { try { localStorage.setItem("gzclp_v4",JSON.stringify(state)); } catch {} }, [state]);

  const TABS = [
    { id:"dashboard", icon:"⚡", label:"Dashboard" },
    { id:"log",       icon:"✏️", label:"Log"       },
    { id:"history",   icon:"📋", label:"History"   },
    { id:"analytics", icon:"📊", label:"Analytics" },
    { id:"muscles",   icon:"💪", label:"Muscles"   },
    { id:"data",      icon:"💾", label:"Data"      },
  ];

  return (
    <>
      <style>{`
        *{box-sizing:border-box;margin:0;padding:0;}
        ::-webkit-scrollbar{width:4px;}::-webkit-scrollbar-track{background:#07070e;}::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.1);border-radius:2px;}
        input:focus,textarea:focus,select:focus{border-color:#ff5c00!important;box-shadow:0 0 0 3px rgba(255,92,0,0.12);outline:none;}
        button:hover{filter:brightness(1.12);}button:active{transform:scale(0.97);}
        select option{background:#1a1a28;}
      `}</style>
      <div style={{ minHeight:"100vh",background:C.bg,color:C.text,fontFamily:"'Inter',sans-serif",overflowX:"hidden",maxWidth:"100vw" }}>
        <div style={{ background:C.surf,borderBottom:`1px solid ${C.border}`,position:"sticky",top:0,zIndex:50 }}>
          <div style={{ maxWidth:1100,margin:"0 auto",padding:"0 16px" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",height:54 }}>
              <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                <div style={{ width:28,height:28,background:C.orange,borderRadius:6,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
                  <svg viewBox="0 0 100 100" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display:"block" }}>
                    <g fill="none" stroke="#fff" strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" transform="translate(50 78)">
                      <path d="M0 0 C-5 -12, -6 -24, 0 -36 C6 -24, 5 -12, 0 0 Z" transform="rotate(-65)"/>
                      <path d="M0 0 C-5 -12, -6 -24, 0 -36 C6 -24, 5 -12, 0 0 Z" transform="rotate(65)"/>
                      <path d="M0 0 C-6 -14, -7 -30, 0 -46 C7 -30, 6 -14, 0 0 Z" transform="rotate(-32)"/>
                      <path d="M0 0 C-6 -14, -7 -30, 0 -46 C7 -30, 6 -14, 0 0 Z" transform="rotate(32)"/>
                      <path d="M0 0 C-6 -16, -7 -38, 0 -56 C7 -38, 6 -16, 0 0 Z"/>
                    </g>
                  </svg>
                </div>
                <div>
                  <div style={{ fontFamily:"'Russo One',sans-serif",fontSize:14,letterSpacing:"0.06em" }}>GZCLP</div>
                  <div style={{ fontSize:9,color:C.muted,letterSpacing:"0.12em",textTransform:"uppercase" }}>Progress Tracker</div>
                </div>
              </div>
              <div style={{ display:"flex",gap:10,alignItems:"center",fontSize:11,color:C.muted,flexShrink:0 }}>
                <span style={{ fontFamily:"'JetBrains Mono',monospace" }}>Day <span style={{ color:C.orange,fontWeight:700,fontSize:13 }}>{state.currentDay}</span>/4</span>
                <span>{state.sessions.length} sessions</span>
              </div>
            </div>
            {/* Nav: scrollable on narrow screens so it never overflows */}
            <div style={{ display:"flex",overflowX:"auto",WebkitOverflowScrolling:"touch",scrollbarWidth:"none",msOverflowStyle:"none" }}>
              {TABS.map(t=>(
                <button key={t.id} onClick={()=>setTab(t.id)} style={{ padding:"10px 12px",border:"none",background:"transparent",cursor:"pointer",color:tab===t.id?C.orange:C.muted,fontWeight:tab===t.id?700:500,fontSize:13,borderBottom:tab===t.id?`2px solid ${C.orange}`:"2px solid transparent",display:"flex",alignItems:"center",gap:4,transition:"all 0.15s",fontFamily:"'Inter',sans-serif",whiteSpace:"nowrap",flexShrink:0 }}>
                  <span style={{ fontSize:14 }}>{t.icon}</span><span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div style={{ maxWidth:1100,margin:"0 auto",padding:"20px 16px 80px" }}>
          {tab==="dashboard" && <Dashboard state={state} dispatch={dispatch} goLog={()=>setTab("log")} />}
          {tab==="log"       && <LogWorkout state={state} dispatch={dispatch} onDone={()=>{window.scrollTo({top:0,behavior:"smooth"});setTab("dashboard");}} />}
          {tab==="history"   && <History    state={state} dispatch={dispatch} />}
          {tab==="analytics" && <Analytics  state={state} />}
          {tab==="muscles"   && <MuscleGroupAnalytics state={state} />}
          {tab==="data"      && <DataTab    state={state} dispatch={dispatch} />}
        </div>
      </div>
    </>
  );
}
