
/**
 * Connexion puis choix du rôle, dans les deux éditions, avec un faux Supabase (les règles du serveur sont
 * testées à part : supabase/tests/roles.test.ts).
 */
global.IS_REACT_ACT_ENVIRONMENT = true;

const USER = { id: 'u1', email: 'awa@test.sn', user_metadata: { full_name: 'Awa' } };
let server; // { role, teacher, class, classes } ou null = hors ligne
let calls;

const account = () => ({ user_id: USER.id, teacher: 'none', class: null, classes: [], ...server });

const load = ({ edition, user = USER, native = false, configured = true }) => {
  jest.resetModules();
  process.env.REACT_APP_EDITION = edition;
  window.Capacitor = native ? { isNativePlatform: () => true } : undefined;
  jest.doMock('../entry/EntryScreen', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div>, LegalLinks: () => null }));
  jest.doMock('../../lib/supabase', () => ({
    isSupabaseConfigured: configured,
    supabase: {
      rpc: async (name, args) => {
        calls.push([name, args]);
        if (!server) return { data: null, error: { message: 'Failed to fetch' } };
        if (name === 'choose_role') server = { ...server, role: args.p_role, };
        return { data: account(), error: null };
      },
      channel: () => ({ on() { return this; }, subscribe() {} }),
      removeChannel: () => {},
    },
  }));
  jest.doMock('../../context/AuthContext', () => ({
    useAuth: () => ({ ready: true, user, signInWithGoogle: jest.fn(), signOut: jest.fn() }),
    accountInfo: () => ({ name: 'Awa', email: USER.email }),
  }));
  return {
    AuthGate: require('../AuthGate').default,
    RoleGate: require('./RoleGate').default,
    Provider: require('../../context/AccountRoleContext').AccountRoleProvider,
    React: require('react'),
    createRoot: require('react-dom/client').createRoot,
  };
};

// React est rechargé avec les composants (une seule instance) après chaque `resetModules`.
let act;
let root;
let box;
const render = async (options) => {
  const { AuthGate, RoleGate, Provider, React, createRoot } = load(options);
  act = React.act;
  box = document.createElement('div');
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => {
    root.render(<AuthGate><Provider><RoleGate><p>MES CAHIERS</p></RoleGate></Provider></AuthGate>);
  });
};
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.startsWith(text));

beforeEach(() => {
  localStorage.clear();
  calls = [];
  server = { role: null };
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  delete window.Capacitor;
});
afterAll(() => delete process.env.REACT_APP_EDITION);

describe.each(['public', 'school'])('édition %s (web)', (edition) => {
  test('sans compte : connexion obligatoire', async () => {
    await render({ edition, user: null });
    expect(box.textContent).toContain('Se connecter avec Google');
    expect(box.textContent).not.toContain('MES CAHIERS');
  });

  test.each([['Élève', 'student'], ['Autre', 'other']])('inscription « %s »', async (label, role) => {
    await render({ edition });
    expect(box.textContent).toContain('Qui es-tu ?');
    expect(box.textContent).not.toMatch(/MES CAHIERS|Enseignant|Jok+o+Note/);
    await act(async () => button(label).click());
    expect(calls).toContainEqual(['choose_role', { p_role: role }]);
    expect(box.textContent).toContain('MES CAHIERS');
  });

  test('rôle déjà choisi : pas de question, même hors ligne ensuite', async () => {
    server = { role: 'student' };
    await render({ edition });
    expect(box.textContent).toContain('MES CAHIERS');
    act(() => root.unmount());
    box.remove();
    server = null;
    await render({ edition });
    expect(box.textContent).toContain('MES CAHIERS');
  });

  test('compte enseignant : ses cahiers directement, sans écran de redirection', async () => {
    server = { role: 'teacher', teacher: 'approved' }; // base d'avant 2.26
    await render({ edition });
    expect(box.textContent).toContain('MES CAHIERS');
    expect(box.textContent).not.toMatch(/Jok+o+Note|bureau/);
  });

  test('serveur injoignable et rien en mémoire : les cahiers restent accessibles', async () => {
    server = null;
    await render({ edition });
    expect(box.textContent).toContain('MES CAHIERS');
  });
});

test('tablette d’école en kiosque sans compte : les cahiers s’ouvrent directement', async () => {
  await render({ edition: 'school', user: null, native: true });
  expect(box.textContent).toContain('MES CAHIERS');
  expect(calls).toEqual([]);
});

test('application grand public native : connexion toujours obligatoire', async () => {
  await render({ edition: 'public', user: null, native: true });
  expect(box.textContent).toContain('Se connecter avec Google');
});

test('école fabriquée sans Supabase : rien ne change', async () => {
  await render({ edition: 'school', user: null, configured: false });
  expect(box.textContent).toContain('MES CAHIERS');
});
