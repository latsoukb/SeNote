/** Place utilisée dans le compte Google (Drive, Gmail et Photos partagent le même espace). */
export const formatBytes = (n) => {
  const units = [
    [1e12, 'To'],
    [1e9, 'Go'],
    [1e6, 'Mo'],
    [1e3, 'Ko'],
  ];
  const [size, unit] = units.find(([s]) => n >= s) || [1, 'o'];
  return `${(n / size).toLocaleString('fr-FR', { maximumFractionDigits: size >= 1e9 ? 1 : 0 })} ${unit}`;
};

/** { ratio, level: 'ok' | 'high' | 'full', label } ; `limit` null = illimité. */
export const quotaInfo = ({ usage, limit }) => {
  if (!limit) return { ratio: 0, level: 'ok', label: `${formatBytes(usage)} utilisés` };
  const ratio = Math.min(1, usage / limit);
  const level = ratio >= 0.98 ? 'full' : ratio >= 0.9 || limit - usage < 500e6 ? 'high' : 'ok';
  return { ratio, level, label: `${formatBytes(usage)} sur ${formatBytes(limit)}` };
};
