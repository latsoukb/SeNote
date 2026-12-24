import { formatBytes, quotaInfo } from './quota';

test('barre de stockage : textes et alertes', () => {
  expect(formatBytes(3.2e9)).toBe('3,2 Go');
  expect(formatBytes(850e6)).toBe('850 Mo');
  expect(quotaInfo({ usage: 3e9, limit: 15e9 })).toMatchObject({ level: 'ok', label: '3 Go sur 15 Go' });
  expect(quotaInfo({ usage: 14e9, limit: 15e9 }).level).toBe('high');
  expect(quotaInfo({ usage: 14.9e9, limit: 15e9 }).level).toBe('full');
  expect(quotaInfo({ usage: 2e9, limit: null })).toMatchObject({ level: 'ok', ratio: 0 });
});
