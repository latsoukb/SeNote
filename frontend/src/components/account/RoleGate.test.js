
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

test.each(['public', 'school'])('application %s sur tablette : compte Google obligatoire', async (edition) => {
  await render({ edition, user: null, native: true });
  expect(box.textContent).toContain('Se connecter avec Google');
  expect(box.textContent).not.toMatch(/MES CAHIERS|sans me connecter/);
  expect(calls).toEqual([]);
});

const NOTEBOOKS = JSON.stringify({ version: 3, folders: [], notebooks: [{ id: 'n1', title: 'Maths' }], trash: null });

test('tablette d’avant avec des cahiers écrits sans compte : ils restent ouvrables', async () => {
  localStorage.setItem('senote-data-v3', NOTEBOOKS);
  await render({ edition: 'school', user: null, native: true });
  expect(box.textContent).toContain('rejoindront le premier compte Google');
  await act(async () => button('Ouvrir mes cahiers').click());
  expect(box.textContent).toContain('MES CAHIERS');
});

test('compte déconnecté : ses cahiers ne s’ouvrent pas sans lui', async () => {
  localStorage.setItem('senote-data-v3', NOTEBOOKS);
  localStorage.setItem('senote-device-owner', 'u1');
  await render({ edition: 'school', user: null, native: true });
  expect(box.textContent).not.toMatch(/sans me connecter/);
});
