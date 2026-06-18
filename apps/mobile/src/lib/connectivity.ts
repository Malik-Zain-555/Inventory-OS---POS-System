type ConnectivityState = {
  networkAvailable: boolean;
  apiReachable: boolean;
};

type Listener = (state: ConnectivityState) => void;

let currentState: ConnectivityState = {
  networkAvailable: true,
  apiReachable: false,
};
const listeners = new Set<Listener>();

export function getConnectivityState(): ConnectivityState {
  return currentState;
}

export function isOnline(): boolean {
  return currentState.networkAvailable && currentState.apiReachable;
}

export function setNetworkAvailable(networkAvailable: boolean): void {
  update({ networkAvailable });
}

export function reportApiReachable(): void {
  update({ apiReachable: true });
}

export function reportApiUnavailable(): void {
  update({ apiReachable: false });
}

export function subscribeConnectivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(patch: Partial<ConnectivityState>): void {
  const next = { ...currentState, ...patch };
  if (
    next.networkAvailable === currentState.networkAvailable &&
    next.apiReachable === currentState.apiReachable
  ) {
    return;
  }

  currentState = next;
  listeners.forEach((listener) => listener(currentState));
}
