/** Moodi can bring up a reviewed session in a later chat, so the server has to know it was deleted. */
export async function deleteRecordingRequest(apiUrl: string, id: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(`${apiUrl}/recordings/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
  if (response?.status === 204) return;
  // The server no longer has it, so only this device is left. An offline tunnel also answers 404, without this text.
  const body = response?.status === 404 ? await response.json().catch(() => null) : null;
  if (body?.detail === 'Recording not found.') return;
  throw new Error('Moodi couldn’t be reached. Nothing was deleted. Please try again.');
}
