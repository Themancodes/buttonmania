// Keeps a device connected. Used by the screens in the browser and by the load test in Node.
import type { ClientMsg, ServerMsg, State } from './types.ts';

const PING_MS = 2000, SILENCE_MS = 4500, CONNECT_MS = 2000, RESEND_MS = 250, RETRY_MS = [100, 250, 500, 1000];

export type Client = ReturnType<typeof connect>;
export function connect({ url, first, onMessage, onStatus, Socket = WebSocket }: {
  url: string;
  first: Extract<ClientMsg, { t: 'create' | 'hello' }>;
  onMessage: (m: ServerMsg) => void;
  onStatus?: (online: boolean) => void;
  Socket?: new (url: string) => WebSocket;
}) {
  let ws: WebSocket | null = null, stopped = false, online = false, tries = 0, heard = 0, gap = 0;
  let retry: ReturnType<typeof setTimeout> | undefined, giveUp: ReturnType<typeof setTimeout> | undefined;
  let state: State | null = null, buzzing: number | null = null;

  const send = (m: ClientMsg) => { if (ws?.readyState !== 1) return false; ws.send(JSON.stringify(m)); return true; };
  const status = (now: boolean) => { if (now !== online) { online = now; onStatus?.(now); } };
  const detach = () => { if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); ws = null; } clearTimeout(giveUp); };

  // Android stops performance.now() while the phone sleeps, so a countdown would resume where it was. Both clocks drifting apart shows it.
  const clockGap = () => Date.now() - performance.now(), slept = () => Math.abs(clockGap() - gap) > 250;

  function open() {
    clearTimeout(retry); detach();
    if (stopped) return;
    const mine = ws = new Socket(url);
    giveUp = setTimeout(lost, CONNECT_MS); // a phone without Wi-Fi can hang here for a minute
    mine.onopen = () => { clearTimeout(giveUp); heard = performance.now(); gap = clockGap(); send(first); };
    mine.onmessage = e => { heard = performance.now(); receive(JSON.parse(e.data)); };
    mine.onclose = lost; mine.onerror = () => {}; // a close always follows
  }
  function lost() {
    detach(); status(false);
    if (!stopped) retry = setTimeout(open, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
  }
  function receive(m: ServerMsg) {
    if (m.t === 'pong') return;
    if (m.t === 'welcome') first = { t: 'hello', slug: m.slug, token: m.token };
    else if ((m.t === 'visitor' || m.t === 'password') && first.t === 'hello') first.token = m.token;
    else if (m.t === 'bye') { stopped = true; stop(); }
    else if (m.t === 'state') {
      state = m;
      if (buzzing !== m.openId || !m.canBuzz) buzzing = null;
      else buzzAgain();
    }
    if (m.t === 'state' || m.t === 'visitor' || m.t === 'password') { tries = 0; status(true); }
    onMessage(m);
  }
  const buzzAgain = () => { if (buzzing != null) send({ t: 'buzz', openId: buzzing }); };

  const beat = setInterval(() => {
    if (ws?.readyState !== 1) return;
    if (slept()) open(); else if (performance.now() - heard > SILENCE_MS) lost(); else send({ t: 'ping' });
  }, PING_MS);
  const resend = setInterval(buzzAgain, RESEND_MS);
  function stop() { stopped = true; clearInterval(beat); clearInterval(resend); clearTimeout(retry); detach(); }
  open();

  return {
    /** False when there is no connection right now. */
    send,
    /** Sent at once, and again until the server has answered. False when the button is not live. */
    buzz() {
      if (!state?.canBuzz) return false;
      if (buzzing !== state.openId) { buzzing = state.openId; buzzAgain(); }
      return true;
    },
    password(password: string) { if (first.t === 'hello') { first.password = password; send(first); } },
    /** Call when the phone wakes up or gets its network back. */
    wake() { if (stopped) return; if (ws?.readyState === 1 && !slept() && performance.now() - heard < SILENCE_MS) send({ t: 'ping' }); else { tries = 0; open(); } },
    close: stop,
    get token() { return first.t === 'hello' ? first.token : undefined; },
  };
}
