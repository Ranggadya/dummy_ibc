import { useEffect, useRef, useState } from "react";
const API = import.meta.env.VITE_API_URL || "";

export function useWIBClock() {
  const [now, setNow] = useState<Date>(new Date());
  const offsetRef = useRef(0); 

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const r = await fetch(`${API}/api/v1/dbtime`);
        const j = await r.json();
        const server = new Date(j.db_time).getTime();
        const client = Date.now();
        if (mounted) offsetRef.current = server - client;
      } catch {
        offsetRef.current = 0;
      }
    })();

    const id = setInterval(() => {
      const t = new Date(Date.now() + offsetRef.current);
      if (mounted) setNow(t);
    }, 1000);

    return () => { mounted = false; clearInterval(id); };
  }, []);

  const dateText = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", dateStyle: "long"
  }).format(now);

  const timeText = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", timeStyle: "medium"
  }).format(now);

  return { now, dateText, timeText };
}
