import fetch from "node-fetch";

export async function handler() {
  try {
    // Collect all ICAL_URL_X env vars
    const urls = Object.keys(process.env)
      .filter((key) => key.startsWith("ICAL_URL_"))
      .map((key) => process.env[key])
      .filter(Boolean);

    if (urls.length === 0) {
      return { statusCode: 500, body: "No calendar URLs set" };
    }

    // Fetch each calendar feed
    const results = await Promise.all(
      urls.map(async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return await res.text();
        } catch (err) {
          console.error("Error fetching", url, err.message);
          return null;
        }
      })
    );

    // Filter out failed fetches
    const valid = results.filter(Boolean);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(valid),
    };
  } catch (err) {
    return { statusCode: 500, body: `Error: ${err.message}` };
  }
}

