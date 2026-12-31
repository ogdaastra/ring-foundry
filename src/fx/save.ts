interface Host { use: (name: string) => Promise<{ save: (file: { filename: string; data: Blob }) => Promise<unknown> } | null> }

/** Hands a file to the player. A page shown inside Claude cannot start a download itself, so there it asks Claude to. */
export async function saveFile(data: Blob, filename: string) {
  const host = (window as unknown as { claude?: Host }).claude;
  if (host?.use) {
    // Saying no to the prompt is an answer, not a fault.
    try { await (await host.use('downloads'))?.save({ filename, data }); } catch (error) { console.info('Not saved', error); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
}
