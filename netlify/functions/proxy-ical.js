// netlify/functions/proxy-ical.js
import ical from "ical";

export async function handler() {
  try {
    // get all env vars that start with ICAL_URL_
    const urls = Object.entries(process.env)
      .filter(([key]) => key.startsWith("ICAL_URL_"))
      .map(([_, value]) => value)
      .filter(Boolean);

    if (urls.length === 0) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "No ICAL_URL_ environment variables found." })
      };
    }

    const bookedDates = {};

    for (const url of urls) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
      const icalText = await res.text();
      const events = ical.parseICS(icalText);

      for (const key in events) {
        const ev = events[key];
        if (ev.type === "VEVENT" && ev.start && ev.end) {
          let current = new Date(ev.start);
          const end = new Date(ev.end);
          while (current < end) {
            const dateStr = current.toISOString().split("T")[0];
            bookedDates[dateStr] = true;
            current.setDate(current.getDate() + 1);
          }
        }
      }
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookedDates })
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message })
    };
  }
}
