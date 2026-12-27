import { MAX_FOLDER_SHARE, formatFriendCode, formatMessageTime, friendlyError, initials, mergeMessages, parseLookup, ringPositions, splitFriends, totalUnread , applyIncoming, captionOf, chatRows, quoteOf, fold, isRetryable, presenceLabel, receiptOf,
} from './logic';

describe('recherche d’ami', () => {
  test('e-mail', () => {
    expect(parseLookup('  Awa@Example.com ')).toEqual({ kind: 'email', value: 'Awa@Example.com' });
    expect(parseLookup('pas-un-mail@')).toBeNull();
    expect(parseLookup('a@b')).toBeNull();
  });
  test('code d’ami, avec tiret, espaces et minuscules', () => {
    expect(parseLookup('abcd-efgh')).toEqual({ kind: 'code', value: 'ABCDEFGH' });
    expect(parseLookup('M28U 97RM')).toEqual({ kind: 'code', value: 'M28U97RM' });
  });
  test('rien d’exploitable', () => {
    expect(parseLookup('')).toBeNull();
    expect(parseLookup('abc')).toBeNull();
    expect(parseLookup('ABCDEFGH1')).toBeNull();
    expect(parseLookup('ILOO0011')).toBeNull(); // lettres et chiffres ambigus : jamais dans un code
  });
  test('affichage du code', () => {
    expect(formatFriendCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(formatFriendCode('')).toBe('');
  });
});

describe('listes et messages', () => {
  test('séparation amis / demandes', () => {
    const rows = [
      { user_id: 1, status: 'accepted', direction: 'out' },
      { user_id: 2, status: 'pending', direction: 'in' },
      { user_id: 3, status: 'pending', direction: 'out' },
    ];
    const s = splitFriends(rows);
    expect([s.friends.length, s.incoming[0].user_id, s.outgoing[0].user_id]).toEqual([1, 2, 3]);
  });
  test('fusion de messages : sans doublon, dans l’ordre', () => {
    const a = { id: 'a', created_at: '2026-01-01T10:00:00Z', body: '1' };
    const b = { id: 'b', created_at: '2026-01-01T10:05:00Z', body: '2' };
    const out = mergeMessages([b], [a, b, { ...b, read_at: 'x' }]);
    expect(out.map((m) => m.id)).toEqual(['a', 'b']);
    expect(out[1].read_at).toBe('x');
  });
  test('non lus', () => {
    expect(totalUnread([{ unread: 2 }, { unread: 0 }, { unread: 3 }])).toBe(5);
    expect(totalUnread()).toBe(0);
  });
  test('heure des messages', () => {
    const now = new Date(2026, 2, 15, 18, 0).getTime();
    expect(formatMessageTime(new Date(2026, 2, 15, 14, 5).toISOString(), now)).toMatch(/14[:h]05/);
    expect(formatMessageTime(new Date(2026, 2, 14, 23, 0).toISOString(), now)).toBe('hier');
    expect(formatMessageTime(new Date(2026, 1, 3, 9, 0).toISOString(), now)).toMatch(/3 févr/);
    expect(formatMessageTime('n’importe quoi')).toBe('');
  });
  test('initiales', () => {
    expect(initials('Awa Diop')).toBe('AD');
    expect(initials('')).toBe('?');
  });
});

describe('erreurs et disposition', () => {
  test('messages d’erreur lisibles', () => {
    expect(friendlyError({ message: 'rate_limited' })).toMatch(/Trop d’essais/);
    expect(friendlyError(new Error('Failed to fetch'))).toMatch(/connexion/);
    expect(friendlyError({ message: 'xyz' })).toMatch(/erreur/);
    expect(friendlyError({ message: 'too_big' })).toMatch(/25 Mo/);
  });
  test('visages en cercle : le premier en haut, tous à distance égale du centre', () => {
    const p = ringPositions(5);
    expect(p).toHaveLength(5);
    expect(Math.round(p[0].x)).toBe(50);
    expect(p[0].y).toBeLessThan(20);
    p.forEach(({ x, y }) => expect(Math.round(Math.hypot(x - 50, y - 50))).toBe(38));
    expect(ringPositions(0)).toEqual([]);
  });
  test('plafond d’un dossier', () => expect(MAX_FOLDER_SHARE).toBe(10));
});

describe('applyIncoming', () => {
  const at = (s) => `2026-12-26T10:00:0${s}Z`;
  const list = [
    { user_id: 'a', last_body: 'x', last_at: at(1), unread: 0 },
    { user_id: 'b', last_body: 'y', last_at: at(0), unread: 2 },
  ];
  it('remonte la discussion et compte le non lu', () => {
    const out = applyIncoming(list, { sender_id: 'b', body: 'z', created_at: at(5) });
    expect(out.map((c) => [c.user_id, c.unread, c.last_body])).toEqual([['b', 3, 'z'], ['a', 0, 'x']]);
  });
  it('ne compte pas ce qui est lu à l’écran, ni un message déjà connu', () => {
    expect(applyIncoming(list, { sender_id: 'b', body: 'z', created_at: at(5) }, true)[0].unread).toBe(0);
    expect(applyIncoming(list, { sender_id: 'a', body: 'x', created_at: at(1) })).toBe(list);
  });
});

describe('messagerie', () => {
  const at = (s) => new Date(2026, 2, 10, 12, 0, s).toISOString();

  test('accusés à deux : envoyé, distribué, lu', () => {
    expect(receiptOf({ created_at: at(0) }, 'moi')).toBe('sent');
    expect(receiptOf({ created_at: at(0), delivered_at: at(1) }, 'moi')).toBe('delivered');
    expect(receiptOf({ created_at: at(0), delivered_at: at(1), read_at: at(2) }, 'moi')).toBe('read');
  });

  test('accusés de groupe : tous les membres présents à l’envoi, pas les nouveaux', () => {
    const member = (user_id, read, delivered, joined = 0) => ({ user_id, joined_at: at(joined), last_read_at: at(read), last_delivered_at: at(delivered) });
    const msg = { created_at: at(10) };
    const list = [member('moi', 0, 0), member('a', 11, 11), member('b', 0, 11), member('nouveau', 0, 0, 20)];
    expect(receiptOf(msg, 'moi', list)).toBe('delivered');
    expect(receiptOf(msg, 'moi', [member('a', 11, 11), member('b', 12, 12)])).toBe('read');
    expect(receiptOf(msg, 'moi', [])).toBe('sent');
  });

  test('une réponse en retard n’efface pas « lu »', () => {
    const [m] = mergeMessages([{ id: 'a', created_at: at(0), read_at: at(1), delivered_at: at(1) }], [{ id: 'a', created_at: at(0), read_at: null }]);
    expect(receiptOf(m, 'moi')).toBe('read');
  });

  test('réseau coupé : on réessaie ; refus du serveur : non', () => {
    expect(isRetryable({ message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isRetryable({ message: 'rate_limited' })).toBe(true);
    expect(isRetryable({ message: 'not_allowed' })).toBe(false);
  });

  test('présence, recherche sans accents et liste unique triée', () => {
    expect(presenceLabel({ online: true })).toBe('en ligne');
    expect(presenceLabel(undefined)).toBe('');
    expect(presenceLabel({ online: false, last_seen: at(0) }, Date.parse(at(30)))).toMatch(/^vu aujourd’hui à 12:00/);
    expect(fold('  Élève Ndèye ')).toBe('eleve ndeye');
    const rows = chatRows(
      [{ user_id: 'a', last_at: at(1), last_body: 'x', unread: 2 }],
      new Map([['a', { display_name: 'Awa' }]]),
      [{ id: 'g', name: 'Maths', last_at: at(5), last_sender: 'moi', last_body: 'y' }],
      'moi'
    );
    expect(rows.map((r) => [r.name, r.isGroup, r.fromMe])).toEqual([['Maths', true, true], ['Awa', false, undefined]]);
  });
});

describe('photos, vocaux, réponses, suppression', () => {
  test('un message supprimé le reste, même si une lecture plus ancienne arrive ensuite', () => {
    const at = '2026-12-26T12:00:00Z';
    const gone = { id: '1', kind: 'deleted', body: 'Message supprimé', media_path: null, created_at: at };
    const late = { id: '1', kind: 'image', body: 'secret', media_path: 'a/b.jpg', created_at: at };
    expect(mergeMessages([gone], [late])[0]).toMatchObject({ kind: 'deleted', body: 'Message supprimé', media_path: null });
    expect(mergeMessages([late], [gone])[0]).toMatchObject({ kind: 'deleted', media_path: null });
  });
  test('citation et légende', () => {
    expect(quoteOf(null)).toBe('Message plus ancien');
    expect(quoteOf({ kind: 'voice', body: 'x' })).toBe('Message vocal');
    expect(captionOf({ kind: 'image', body: 'Photo' })).toBe('');
    expect(captionOf({ kind: 'text', body: 'Photo' })).toBe('Photo');
  });
});
