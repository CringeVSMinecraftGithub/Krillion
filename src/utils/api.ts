const EXTERNAL_SERVER_URL =
  ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SERVER_URL)?.replace(
    /\/$/,
    ''
  ) || '';

export function getExternalServerUrl(): string {
  return EXTERNAL_SERVER_URL;
}

export function apiUrl(path: string): string {
  return EXTERNAL_SERVER_URL ? `${EXTERNAL_SERVER_URL}${path}` : path;
}
