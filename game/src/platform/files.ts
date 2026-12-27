/**
 * Audio and icons of the portal builds. Playgama ships them as files next to the page; CrazyGames takes no archives,
 * so its build is one page that carries them itself (base64 by path, see vite.config.ts).
 */
declare global { interface Window { gameFiles?: Record<string, string> } }

export const iconsUrl = () => (__CRAZYGAMES__ ? `data:image/webp;base64,${window.gameFiles!['icons.webp']}` : './icons.webp');

export async function loadAudio(name: string): Promise<ArrayBuffer | null> {
  if (__CRAZYGAMES__) {
    const raw = window.gameFiles?.[`audio/${name}.mp3`];
    return raw ? Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)).buffer : null;
  }
  const r = await fetch(`./audio/${name}.mp3`);
  return r.ok ? r.arrayBuffer() : null;
}
