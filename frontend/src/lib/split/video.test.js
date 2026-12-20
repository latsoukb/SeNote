import { isPlayableVideoFile, parseVideoUrl } from './video';

describe('liens vidéo', () => {
  test.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('YouTube %s', (url, id) => {
    const v = parseVideoUrl(url);
    expect(v.provider).toBe('youtube');
    expect(v.embedUrl).toBe(`https://www.youtube-nocookie.com/embed/${id}?rel=0`);
  });
  test('YouTube garde l’instant de départ', () => {
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=90').embedUrl).toContain('start=90');
  });
  test('Vimeo, y compris les vidéos non répertoriées', () => {
    expect(parseVideoUrl('https://vimeo.com/76979871').embedUrl).toBe('https://player.vimeo.com/video/76979871');
    expect(parseVideoUrl('https://vimeo.com/76979871/abcdef0123').embedUrl).toBe('https://player.vimeo.com/video/76979871?h=abcdef0123');
    expect(parseVideoUrl('https://player.vimeo.com/video/76979871').provider).toBe('vimeo');
  });
  test('tout le reste est refusé : autres sites, faux domaines, scripts', () => {
    ['https://example.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtube.com/watch?v=court', '', 'pas un lien', 'https://vimeo.com/chaine'].forEach((u) => {
      expect(parseVideoUrl(u)).toBeNull();
    });
  });
  test('fichiers vidéo', () => {
    expect(isPlayableVideoFile({ type: 'video/mp4', name: 'a' })).toBe(true);
    expect(isPlayableVideoFile({ type: '', name: 'cours.MOV' })).toBe(true);
    expect(isPlayableVideoFile({ type: 'application/pdf', name: 'a.pdf' })).toBe(false);
  });
});
