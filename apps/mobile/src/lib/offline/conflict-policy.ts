export function shouldRetryClientUpdate(
  clientUpdatedAt: string,
  serverUpdatedAt: string,
): boolean {
  const clientTime = Date.parse(clientUpdatedAt);
  const serverTime = Date.parse(serverUpdatedAt);

  if (!Number.isFinite(clientTime) || !Number.isFinite(serverTime)) {
    return false;
  }

  return clientTime > serverTime;
}
