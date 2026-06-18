import type { Session } from "../types/api";
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from "./storage";

type Listener = (session: Session | null) => void;

let currentSession: Session | null = null;
const listeners = new Set<Listener>();

export function getSession(): Session | null {
  return currentSession;
}

export async function hydrateSession(): Promise<Session | null> {
  const raw = await readStoredSession();

  try {
    currentSession = raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    await clearStoredSession();
    currentSession = null;
  }

  notify();
  return currentSession;
}

export async function setSession(session: Session | null): Promise<void> {
  currentSession = session;

  if (session) {
    await writeStoredSession(JSON.stringify(session));
  } else {
    await clearStoredSession();
  }

  notify();
}

export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener(currentSession));
}
