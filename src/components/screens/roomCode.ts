export type PreGameScreen = 'HOME' | 'MODE' | 'LOCAL_SETUP' | 'ONLINE_ENTRY' | 'LOBBY';

export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const queryMatch = trimmed.match(/[?&]room=([A-Za-z0-9]{4,10})/i);
  if (queryMatch?.[1]) {
    return queryMatch[1].toUpperCase().slice(0, 8);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const fromParam = parsed.searchParams.get('room');
      if (fromParam) {
        return fromParam.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
      }
    } catch {
      // Fall through to phrase/alphanumeric extraction
    }
  }
  const phraseMatch = trimmed.match(/(?:ph[oò]ng|room|m[aã]|code|комната)[\s:#-]*([A-Z0-9]{4,8})/i);
  if (phraseMatch?.[1]) {
    return phraseMatch[1].toUpperCase().slice(0, 8);
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
}
