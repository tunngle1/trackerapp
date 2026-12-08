export function localExport(state: unknown) {
  const localSupplement: Record<string, unknown> = {};
  for (const key of ['mewego-cloud-v1', 'mewego-before-cloud-backup-v1', 'mewego-onboarding-draft-v3']) {
    try { const value = localStorage.getItem(key); if (value !== null) { try { localSupplement[key] = JSON.parse(value); } catch { localSupplement[key] = value; } } } catch { localSupplement[key] = 'Хранилище недоступно'; }
  }
  return { formatVersion: 3, exportedAt: new Date().toISOString(), state, localSupplement };
}

export function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
