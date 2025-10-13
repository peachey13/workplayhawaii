// No imports needed — Netlify (Node 18/20) has global fetch

// ---- Config: plug-and-play via env vars ----
// Either ONE comma-separated list:
//   ICAL_URLS="https://...a.ics, https://...b.ics"
// Or individual vars (use any subset):
//   ICAL_URL_VRBO, ICAL_URL_AIRBNB, ICAL_URL_GOOGLE
function getCalendarUrls() {
  const urls = [];
  if (process.env.ICAL_URLS) {
    urls.push(
      ...process.env.ICAL_URLS.split(",")
        .map(s => s.trim())
        .filter(Boolean)
    );
  }
  for (const key of ["ICAL_URL_VRBO", "ICAL_URL_AIRBNB", "ICAL_URL_GOOGLE"]) {
    if (process.env[key]) urls.push(process.env[key].trim());
  }
  return [...new Set(urls)].filter(Boolean);
}

// Parse YYYYMMDD (all-day) to "YYYY-MM-DD"
function parseIcalDate(value) {
  // Accept "DTSTART;VALUE=DATE:20251006" or "DTSTART:20251006"
  const raw = String(value).split(":").pop().trim();
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d] = m;
  return `${y}-${mo}-${d}`;
}

// Add all dates [start, end) as booked
function addRange(booked, startISO, endISO) {
  const start = new Date(startISO);
  const end = new Date(endISO);
  if (Number.isNaN(start) || Number.isNaN(end) || !(start < end)) return;

  const cur = new Date(start);
  while (cur < end) {
    const ds = cur.toISOString().slice(0, 10);
    booked[ds] = true;
    cur.setDate(cur.getDate() + 1);
  }
}

// Very tolerant .ics parser for VEVENT date ranges
function parseIcsToBooked(icsText) {
  const booked = {};
  if (!icsText || typeof icsText !== "string") return booked;

  // Handle folded lines: join lines starting with space/tab
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const chunks = unfolded.split("BEGIN:VEVENT").slice(1); // skip preamble

  for (const chunk of chunks) {
    const vevent = chunk.split("END:VEVENT")[0] || "";
    const dtStartLine = (vevent.match(/DTSTART[^\n]*\n?/) || [""])[0].trim();
    const dtEndLine = (vevent.match(/DTEND[^\n]*\n?/) || [""])[0].trim();
    if (!dtStartLine || !dtEndLine) continue;

    const startISO = parseIcalDate(dtStartLine.split(":")[1]);
    const endISO = parseIcalDate(dtEndLine.split(":")[1]);
    if (startISO && endISO) addRange(booked, startISO, endISO);
  }
  return booked;
}

// Fetch with timeout so one slow URL doesn’t block all
async function fetchIcs(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

// ---------- CORS helpers ----------
const ALLOWED_ORIGINS = new Set([
  "https://app.gohighlevel.com",
  "https://workplayhawaii.com",
  "https://workplayhawaii.netlify.app",
  // add other embed hosts if needed
]);

function corsHeaders(event) {
  const origin = event.headers?.origin || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://app.gohighlevel.com";
  const reqHeaders = event.headers?.["access-control-request-headers"];
  return {
    "Access-Control-Allow-Origin": allowOrigin,      // reflect known origin
    "Access-Control-Allow-Methods": "GET,OPTIONS",
    "Access-Control-Allow-Headers": reqHeaders || "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    // DO NOT set Allow-Credentials unless you actually send cookies/credentials
  };
}

// ---------- Netlify function ----------
export async function handler(event) {
  // Preflight
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: corsHeaders(event), body: "" };
  }

  try {
    const urls = getCalendarUrls();
    if (urls.length === 0) {
      return {
        statusCode: 400,
        headers: { ...corsHeaders(event), "Content-Type": "application/json" },
        body: JSON.stringify({ error: "No iCal URLs configured. Set ICAL_URLS or ICAL_URL_* env vars." }),
      };
    }

    // Fetch all calendars, merge booked ranges
    const booked = {};
    const results = await Promise.allSettled(urls.map(u => fetchIcs(u)));

    results.forEach((r, idx) => {
      if (r.status === "fulfilled") {
        const add = parseIcsToBooked(r.value);
        Object.assign(booked, add);
      } else {
        // Log which URL failed (visible in Netlify function logs)
        console.error(`ICS fetch failed [${urls[idx]}]:`, r.reason);
      }
    });

    return {
      statusCode: 200,
      headers: { ...corsHeaders(event), "Content-Type": "application/json" },
      body: JSON.stringify({ bookedDates: booked }),
    };
  } catch (err) {
    console.error("proxy-ical error:", err);
    return {
      statusCode: 500,
      headers: { ...corsHeaders(event), "Content-Type": "application/json" },
      body: JSON.stringify({ error: err.message || "Internal error" }),
    };
  }
}

