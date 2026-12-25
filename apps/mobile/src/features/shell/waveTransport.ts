/** Reuse the active, scoped workspace transport; standalone development uses the configured API. */
export function waveEndpoint(workspace: string | undefined, standalone: string | undefined) {
  const base = workspace || standalone?.trim().replace(/\/+$/, '');
  return base ? base + '/wave' : undefined;
}
