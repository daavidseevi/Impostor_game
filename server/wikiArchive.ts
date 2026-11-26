import type { FactItem } from '../src/types/game.ts';

const wikiCache: FactItem[] = [];
const seenWikiKeys = new Set<string>();
let lastFetchAt = 0;

function cleanText(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getCachedWikiFacts(): FactItem[] {
  return wikiCache;
}

export async function harvestWikiFacts(countNeeded = 12): Promise<FactItem[]> {
  const now = Date.now();
  // Avoid hammering Wikimedia API if called back-to-back within 4 seconds
  if (now - lastFetchAt < 4000 && wikiCache.length >= countNeeded) {
    return wikiCache;
  }
  lastFetchAt = now;

  // Pick a random calendar date so every round draws from a different day in history
  const month = Math.floor(Math.random() * 12) + 1;
  const maxDay = month === 2 ? 28 : [4, 6, 9, 11].includes(month) ? 30 : 31;
  const day = Math.floor(Math.random() * maxDay) + 1;
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2800);

  try {
    const res = await fetch(
      `https://es.wikipedia.org/api/rest_v1/feed/onthisday/events/${mm}/${dd}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ElImpostorDatosReales/1.0 (party-game-archive)',
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) {
      return wikiCache;
    }

    const data = (await res.json()) as {
      events?: Array<{ year?: number; text?: string }>;
    };

    const events = Array.isArray(data.events) ? data.events : [];
    for (const ev of events) {
      if (!ev.text || typeof ev.year !== 'number') continue;
      const body = cleanText(ev.text);
      if (body.length < 38 || body.length > 230) continue;
      const key = `wiki-${ev.year}-${body.slice(0, 40)}`;
      if (seenWikiKeys.has(key)) continue;
      seenWikiKeys.add(key);

      const yearLabel =
        ev.year < 0 ? `${Math.abs(ev.year)} a. C.` : `Año ${ev.year}`;
      wikiCache.push({
        id: `wiki-${mm}${dd}-${seenWikiKeys.size}`,
        category: 'historia',
        text: `En ${yearLabel}: ${body.charAt(0).toLowerCase() + body.slice(1)}${body.endsWith('.') ? '' : '.'}`,
        context: `Archivo Wikipedia (${dd}/${mm}) · ${yearLabel}`,
        source: 'Wikipedia ES',
      });
    }
  } catch {
    // Graceful fallback to local curated vault when offline or timed out
  } finally {
    clearTimeout(timeout);
  }

  return wikiCache;
}
