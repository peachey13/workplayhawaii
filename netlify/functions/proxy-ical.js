// proxy-ical.js  — CommonJS syntax so Netlify always finds it

const fetch = global.fetch;

// Hard-coded allowed origin (GoHighLevel app)
const ALLOW_ORIGIN = "https://app.gohighlevel.com";

exports.handler = async (event) => {
  // --- Pre-flight CORS ---
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": ALLOW_ORIGIN,
        "Access-Control-Allow-Methods": "GET,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Requested-With",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
      body: "",
    };
  }

  try {
    const urls = [process.env.ICAL_URL_VRBO, process.env.ICAL_URL_GOOGLE].filter(Boolean);
    const bookedDates = {};

    async function parseIcal(url) {
      const res = await fetch(url);
      const text = await res.text();
      const events = text.split("BEGIN:VEVENT").slice(1);
      for (const e of events) {
        const start = e.match(/DTSTART.*:(\d{8})/);
        const end = e.match(/DTEND.*:(\d{8})/);
        if (!start || !end) continue;
        let s = new Date(`${start[1].slice(0,4)}-${start[1].slice(4,6)}-${start[1].slice(6,8)}`);
        let ee = new Date(`${end[1].slice(0,4)}-${end[1].slice(4,6)}-${end[1].slice(6,8)}`);
        while (s < ee) {
          bookedDates[s.toISOString().split("T")[0]] = true;
          s.setDate(s.getDate() + 1);
        }
      }
    }

    await Promise.all(urls.map(parseIcal));

    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": ALLOW_ORIGIN,
        "Content-Type": "application/json",
        Vary: "Origin",
      },
      body: JSON.stringify({ bookedDates }),
    };
  } catch (err) {
    console.error("proxy-ical error:", err);
    return {
      statusCode: 500,
      headers: {
        "Access-Control-Allow-Origin": ALLOW_ORIGIN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ error: err.message }),
    };
  }
};
