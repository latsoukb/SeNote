import React, { useEffect, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  GraduationCap,
  Info,
  LifeBuoy,
  LogOut,
  Mail,
  Moon,
  Palette,
  PenLine,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  SunMoon,
  Tablet,
  UserRound,
  X,
  IdCard,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { SPRING } from '@/lib/motion';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { ACCENT_OPTIONS } from '../lib/accentThemes';
import { useAccountRole } from '../context/AccountRoleContext';
import RoleSettings, { classLevelText } from './account/RoleSettings';
import { isSupabaseConfigured } from '../lib/supabase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../hooks/useMediaQuery';
import { isNativeApp, isTabletView } from '../lib/platform';
import { isPublicEdition } from '../lib/edition';
import DriveStorageBar from './drive/DriveStorageBar';
import ByokSettings from './ByokSettings';
import AppUpdateSettings from './AppUpdateSettings';
import StudentWifiSettings from './StudentWifiSettings';
import StudentScreenLockSettings from './StudentScreenLockSettings';
import Logo from './Logo';
import Icon from './ui/icon';
import IconButton from './ui/icon-button';
import ActionButton from './ui/action-button';
import ToggleSwitch from './ui/toggle-switch';
import { getKioskStatus, lockEnd, useSchoolLock } from '../lib/kioskLock';
import { useSenia } from '../context/SeniaContext';
import { useSeniaEnabled } from '../lib/senia/access';
import { isSchoolEdition } from '../lib/edition';
import { useAuth, accountInfo } from '../context/AuthContext';
import { useDisplayName } from '../lib/displayName';
import { useEntitlement } from '../context/EntitlementContext';
import { useNotes } from '../context/NotesContext';
import { useSync } from '../context/SyncContext';
import { syncLabel } from '../lib/sync/labels';
import { FREE_NOTEBOOK_LIMIT } from '../lib/freemium';
import { LevelPicker } from './senia/SeniaConversation';
import { APP_BUILD, APP_VERSION, SLOGAN } from '../lib/appInfo';
import { subscriptionSummary } from '../lib/subscription';
import { FAQ, SUPPORT_EMAIL, TABLET_FAQ } from '../lib/support';
import { TABLET_PREMIUM } from '../lib/school/tablet';
import { writeReplayConsent } from '../lib/replay';
import { PRIVACY_PAGE, useReplayConsent } from './ReplayConsent';

/* ── Éléments communs des rubriques ───────────────────────────────────── */

/** Groupe de réglages : un titre discret et une carte. */
const Group = ({ title, footer, children }) => (
  <section className="mb-7">
    {title ? <h3 className="mb-2 px-4 type-footnote font-semibold text-ui-label-2">{title}</h3> : null}
    <div className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
      {children}
    </div>
    {footer ? <p className="mt-2 px-4 type-footnote text-ui-label-2">{footer}</p> : null}
  </section>
);

/** Ligne de réglage : libellé, explication, et un contrôle à droite. */
const Row = ({ label, description, htmlFor, control, children }) => (
  <div className="flex min-h-14 items-center gap-4 border-b border-ui-separator/60 px-4 py-3 last:border-b-0">
    <div className="min-w-0 flex-1">
      <label htmlFor={htmlFor} className="block type-body text-ui-label">
        {label}
      </label>
      {description ? <p className="mt-0.5 type-footnote text-ui-label-2">{description}</p> : null}
    </div>
    {children}
    {control}
  </div>
);

/** Choix exclusif en segments (thème, sens de défilement). */
const Segmented = ({ label, value, options, onChange }) => (
  <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-2xl bg-ui-fill/15 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        role="radio"
        aria-checked={value === o.id}
        onClick={() => onChange(o.id)}
        className={cn(
          'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          value === o.id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
        )}
      >
        <Icon icon={o.icon} size="bar" />
        {o.label}
      </button>
    ))}
  </div>
);

/** Ancien contenu d'un sous-panneau (Drive, Wi‑Fi…) : posé tel quel dans une carte. */
const Panel = ({ children }) => <div className="px-4 py-4">{children}</div>;

/* ── Rubriques ────────────────────────────────────────────────────────── */

const AppearanceSection = () => {
  const { themePreference, setThemePreference, accent, setAccent } = useTheme();
  const { settings, updateSettings, transparencyOn } = useSettings();
  const transparencyAuto = typeof settings.transparencyEffects !== 'boolean';

  return (
    <>
      <Group title="Thème">
        <div className="p-3">
          <Segmented
            label="Thème"
            value={themePreference}
            onChange={setThemePreference}
            options={[
              { id: 'light', label: 'Clair', icon: Sun },
              { id: 'dark', label: 'Sombre', icon: Moon },
              { id: 'system', label: 'Automatique', icon: SunMoon },
            ]}
          />
        </div>
      </Group>
      <Group title="Couleur d’accent" footer="Elle sert à l’outil actif, au bouton principal et à la sélection.">
        <div className="flex flex-wrap gap-1 p-3" role="radiogroup" aria-label="Couleur d’accent">
          {ACCENT_OPTIONS.map((o) => {
            const selected = accent === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setAccent(o.id)}
                className="flex w-[4.5rem] flex-col items-center gap-1.5 rounded-xl py-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]',
                    selected && 'ring-2 ring-offset-2 ring-offset-[hsl(var(--ui-surface))]'
                  )}
                  style={{ backgroundColor: o.swatch, '--tw-ring-color': o.swatch }}
                >
                  {selected ? <Check size={18} className="text-white" aria-hidden="true" /> : null}
                </span>
                <span className="type-caption text-ui-label-2">{o.label}</span>
              </button>
            );
          })}
        </div>
      </Group>
      <Group
        title="Effets visuels"
        footer={
          transparencyAuto
            ? 'Automatique : activés, sauf sur une tablette avec peu de mémoire.'
            : 'Réglé à la main.'
        }
      >
        <Row
          label="Effets de transparence"
          htmlFor="transparency"
          description="Barres translucides qui laissent voir la page en dessous. Sans eux, les barres sont opaques."
          control={
            <ToggleSwitch
              id="transparency"
              checked={transparencyOn}
              onCheckedChange={(v) => updateSettings({ transparencyEffects: v })}
            />
          }
        />
        {!transparencyAuto ? (
          <div className="px-4 py-2">
            <ActionButton variant="plain" className="px-0" onClick={() => updateSettings({ transparencyEffects: null })}>
              Revenir au réglage automatique
            </ActionButton>
          </div>
        ) : null}
      </Group>
    </>
  );
};

const WritingSection = () => {
  const { settings, updateSettings } = useSettings();
  return (
    <>
      <Group>
        <Row
          label="Stylet seul"
          htmlFor="stylus-only"
          description="Le stylet écrit et efface. Le doigt fait défiler et tourne les pages."
          control={
            <ToggleSwitch
              id="stylus-only"
              checked={settings.stylusOnly !== false}
              onCheckedChange={(v) => updateSettings({ stylusOnly: v })}
            />
          }
        />
        <Row
          label="Nouvelle page automatique"
          htmlFor="auto-add"
          description="Une page s’ajoute quand on continue après la dernière page du cahier."
          control={
            <ToggleSwitch
              id="auto-add"
              checked={settings.autoAddPage}
              onCheckedChange={(v) => updateSettings({ autoAddPage: v })}
            />
          }
        />
        {isPublicEdition() ? (
          <Row
            label="Gribouiller pour effacer"
            htmlFor="scribble-erase"
            description="Un zigzag serré avec le stylet sur un mot le fait disparaître. « Annuler » le rend."
            control={
              <ToggleSwitch
                id="scribble-erase"
                checked={settings.scribbleErase !== false}
                onCheckedChange={(v) => updateSettings({ scribbleErase: v })}
              />
            }
          />
        ) : null}
        <Row
          label="Formes automatiques"
          htmlFor="shape-snap"
          description="Trace une ligne, une flèche ou une forme puis reste appuyé : elle devient nette. Touche-la ensuite pour la réajuster."
          control={
            <ToggleSwitch
              id="shape-snap"
              checked={settings.shapeSnap !== false}
              onCheckedChange={(v) => updateSettings({ shapeSnap: v })}
            />
          }
        />
      </Group>
      {isTabletView() ? (
        <Group
          title="Tourner les pages"
          footer="Au doigt, la page se replie comme dans un vrai cahier. Le stylet écrit sans tourner la page."
        >
          <div className="p-3">
            <Segmented
              label="Sens pour tourner la page"
              value={settings.pageTurnDirection}
              onChange={(v) => updateSettings({ pageTurnDirection: v })}
              options={[
                { id: 'horizontal', label: 'Vers la gauche', icon: ArrowLeft },
                { id: 'vertical', label: 'Vers le haut', icon: ArrowUp },
              ]}
            />
          </div>
        </Group>
      ) : (
        <Group title="Sens de défilement des pages" footer="Les nouvelles pages suivent la même direction.">
          <div className="p-3">
            <Segmented
              label="Sens de défilement"
              value={settings.scrollDirection}
              onChange={(v) => updateSettings({ scrollDirection: v })}
              options={[
                { id: 'vertical', label: 'Vers le bas', icon: ArrowDown },
                { id: 'horizontal', label: 'Vers la gauche', icon: ArrowLeft },
              ]}
            />
          </div>
        </Group>
      )}
    </>
  );
};

const PrivacySection = () => {
  const { settings, updateSettings } = useSettings();
  const filmed = useReplayConsent() === 'yes';
  return (
    <>
      <Group
        title="Statistiques"
        footer="Seuls ces quatre gestes sont comptés : ouvrir l’app, créer un cahier, voir l’écran Premium, utiliser SeNia. Jamais le contenu de tes cahiers ni tes messages. Les plantages sont signalés sans aucune donnée personnelle."
      >
        <Row
          label="Statistiques anonymes"
          htmlFor="analytics"
          description={settings.analytics !== false ? 'Activées. Aide à améliorer SeNote.' : 'Désactivées. Aucun geste n’est compté.'}
          control={
            <ToggleSwitch
              id="analytics"
              checked={settings.analytics !== false}
              onCheckedChange={(v) => updateSettings({ analytics: v })}
            />
          }
        />
      </Group>
      <Group
        title="Vidéos d’utilisation"
        footer={
          <>
            Une vidéo montre les écrans ouverts et les boutons touchés. Les textes et les images y sont masqués. Tes pages et ton
            écriture n’y sont jamais. Elle est envoyée à PostHog, en Europe.{' '}
            <a className="underline" href={PRIVACY_PAGE} target="_blank" rel="noreferrer">Règles de confidentialité</a>
          </>
        }
      >
        <Row
          label="Autoriser les vidéos"
          htmlFor="replay"
          description={filmed ? 'Autorisées. Une séance sur dix est enregistrée.' : 'Refusées. Rien n’est enregistré.'}
          control={<ToggleSwitch id="replay" checked={filmed} onCheckedChange={writeReplayConsent} />}
        />
      </Group>
    </>
  );
};

const HelpSection = () => (
  <>
    <Group title="Questions fréquentes">
      {FAQ.map((item) => (
        <FaqItem key={item.q} question={item.q} answer={item.a} />
      ))}
    </Group>
    <Group title="Nous contacter" footer={SUPPORT_EMAIL ? null : 'L’adresse de contact n’est pas encore configurée.'}>
      <Row label="Écrire à l’équipe SeNote" description={SUPPORT_EMAIL || 'Bientôt disponible'}>
        <ActionButton
          variant="primary"
          icon={Mail}
          disabled={!SUPPORT_EMAIL}
          onClick={() => window.open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('SeNote : question')}`, '_self')}
        >
          Envoyer un e-mail
        </ActionButton>
      </Row>
    </Group>
  </>
);

/** Question repliable : le bouton annonce son état (aria-expanded). */
const FaqItem = ({ question, answer }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-ui-separator/60 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center gap-4 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="min-w-0 flex-1 break-words type-body text-ui-label">{question}</span>
        <ChevronRight size={18} aria-hidden="true" className={cn('shrink-0 text-ui-label-3 transition-transform', open && 'rotate-90')} />
      </button>
      {open ? <p className="px-4 pb-4 type-footnote text-ui-label-2 break-words">{answer}</p> : null}
    </div>
  );
};

const LevelSection = () => {
  const { level, setLevel } = useSenia();
  const klass = useAccountRole().account?.class;
  const seniaEnabled = useSeniaEnabled();
  return (
    <Group
      title="Ton niveau"
      footer={`La Bibliothèque s'ouvre sur les documents de ton niveau${seniaEnabled ? ', et SeNia adapte ses explications et ses indices' : ''}.${klass ? ' Ton niveau est fixé par ton enseignant.' : ''}`}
    >
      <div className="p-4">
        {klass ? (
          <p className="type-headline">{classLevelText(klass)} · {klass.name}</p>
        ) : (
          <LevelPicker key={`${level?.level}-${level?.series}`} value={level} onChange={setLevel} compact />
        )}
      </div>
    </Group>
  );
};

/** « Tablette d'école » : quand elle est réservée à SeNote, dit en une phrase. */
const lockText = ({ deviceOwner, hasSchedule, locked, clockDoubt, until, freed, freeUntil }) => {
  if (!deviceOwner) return 'Cette tablette n’est pas gérée par une école : elle reste toujours libre.';
  if (clockDoubt) return 'L’heure de la tablette a reculé. Connecte le Wi‑Fi : elle se remet à l’heure aussitôt. Sans Wi‑Fi, le blocage s’arrête au plus tard après 24 heures.';
  if (freed) return `Libérée par SeNote jusqu’au ${new Date(freeUntil).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`;
  if (locked) return `En cours : SeNote seulement, jusqu’à ${lockEnd(until)}.`;
  if (!hasSchedule) return 'Libre. Elle suivra l’emploi du temps quand tu seras accepté dans une classe.';
  return until ? `Libre. Prochains cours : ${new Date(until).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Libre.';
};

const TabletSection = () => {
  const lock = useSchoolLock();
  useEffect(() => {
    getKioskStatus();
  }, []);
  const left = Math.ceil((lock.premiumUntil - Date.now()) / 86_400_000);
  return (
  <>
    {lock.deviceOwner ? (
      <Group title="Premium" footer="Il suit la tablette, pas le compte : il reste après un changement de compte ou une revente, et ne se copie sur aucun autre appareil.">
        <Row
          label={lock.premium ? TABLET_PREMIUM : 'Premium de la tablette non activé'}
          description={lock.premium ? (left <= 14 ? `Connecte le Wi‑Fi d’ici ${Math.max(1, left)} jour${left > 1 ? 's' : ''} pour le confirmer.` : undefined) : `Connecte le Wi‑Fi. Si rien ne change, écris à ${SUPPORT_EMAIL}.`}
        />
      </Group>
    ) : null}
    <Group title="Heures de cours" footer="Du premier au dernier cours de la journée, pauses comprises, la tablette n’ouvre que SeNote. Après l’école, elle est libre.">
      <Row label={lockText(lock)} />
    </Group>
    <Group title="Wi‑Fi">
      <Panel>
        <StudentWifiSettings />
      </Panel>
    </Group>
    <Group title="Verrou d’écran">
      <Panel>
        <StudentScreenLockSettings />
      </Panel>
    </Group>
    <Group title="Mises à jour">
      <Panel>
        <AppUpdateSettings />
      </Panel>
    </Group>
    <Group title="Casse, vol, revente, blocage" footer={`Toujours bloqué ? Écris à ${SUPPORT_EMAIL} : SeNote peut libérer cette tablette à distance.`}>
      {TABLET_FAQ.map((item) => (
        <FaqItem key={item.q} question={item.q} answer={item.a} />
      ))}
    </Group>
  </>
  );
};

const AboutSection = ({ onClose }) => {
  const { canInstall, isInstalled, install } = usePWAInstall();
  return (
    <>
      <div className="mb-8 flex flex-col items-center gap-3 py-6 text-center">
        <Logo size="xl" />
        <p className="max-w-sm type-callout text-ui-label-2">
          {SLOGAN}
        </p>
        <p className="type-footnote text-ui-label-3" data-testid="app-version">
          Version {APP_VERSION} (build {APP_BUILD})
        </p>
      </div>
      <Group title="Version">
        <Row label="Version installée" control={<span className="type-body font-semibold tabular-nums text-ui-label">{APP_VERSION}</span>} />
        <Row label="Build" control={<span className="type-body tabular-nums text-ui-label-2">{APP_BUILD}</span>} />
      </Group>
      {canInstall || isInstalled ? (
        <Group title="Application">
          <Row
            label={isInstalled ? 'SeNote est installé sur cet appareil' : 'Installer SeNote sur cet appareil'}
            control={
              isInstalled ? null : (
                <ActionButton
                  variant="primary"
                  icon={Download}
                  onClick={async () => {
                    if (await install()) onClose();
                  }}
                >
                  Installer
                </ActionButton>
              )
            }
          />
        </Group>
      ) : null}
    </>
  );
};

const AccountSection = () => {
  const { user, signOut } = useAuth();
  const { plan, premiumUntil, openPremium } = useEntitlement();
  const { notebooks } = useNotes();
  const [confirming, setConfirming] = useState(false);
  const [erasing, setErasing] = useState(false);
  const sync = useSync();
  const { name: shownName } = useDisplayName(user?.id);
  const info = user ? { ...accountInfo(user), ...(shownName ? { name: shownName } : {}) } : null;
  const sub = subscriptionSummary({ plan, premium_until: premiumUntil });
  const syncInfo = syncLabel(sync);
  const erase = async () => {
    const result = await sync.eraseThisDevice();
    if (!result.ok) {
      setErasing(false);
      if (result.reason === 'school') return; // déjà expliqué
      toast.error('Des cahiers ne sont pas encore sur ton Drive', {
        description:
          result.reason === 'disconnected'
            ? 'Connecte d’abord Google Drive, sinon ils seraient perdus.'
            : 'Connecte-toi à Internet et laisse la synchronisation se terminer : tu ne perdras rien.',
      });
    }
  };
  const notebookCount = `${Math.min(notebooks.length, FREE_NOTEBOOK_LIMIT)} cahier${notebooks.length > 1 ? 's' : ''} sur ${FREE_NOTEBOOK_LIMIT}`;
  return (
    <>
    <Group
      title="Abonnement"
      footer={
        sub.state === 'free'
          ? `Gratuit : ${FREE_NOTEBOOK_LIMIT} cahiers modifiables.`
          : sub.canRenew
            ? 'Le mensuel et l’annuel ne sont pas prélevés automatiquement : renouvelle-les quand tu veux.'
            : undefined
      }
    >
      <Row
        label={sub.title}
        description={[sub.detail, sub.state === 'free' ? notebookCount : null].filter(Boolean).join(' · ') || undefined}
      >
        {sub.canRenew ? (
          <ActionButton variant={sub.state === 'expired' ? 'primary' : 'plain'} icon={RefreshCw} onClick={() => openPremium('renew')}>
            {sub.state === 'expired' ? 'Reprendre' : 'Renouveler'}
          </ActionButton>
        ) : sub.state === 'free' ? (
          <ActionButton variant="primary" onClick={() => openPremium('account')}>
            Passer à Premium
          </ActionButton>
        ) : null}
      </Row>
    </Group>
    {sync.enabled ? (
      <Group
        title="Google Drive"
        footer="Tes cahiers, images et PDF sont enregistrés dans le dossier « SeNote » de ton Drive : tu les retrouves sur tes autres appareils. SeNote ne voit que ses propres fichiers. Sans réseau, tout continue et part au retour d’Internet. Les cahiers partagés en direct et les envois entre amis passent par le serveur SeNote."
      >
        <Row label="Sauvegarde" description={[syncInfo.title, syncInfo.detail].filter(Boolean).join(' · ')}>
          {sync.connected && !sync.needsReconnect ? (
            <ActionButton variant="plain" icon={RefreshCw} onClick={sync.syncNow} disabled={syncInfo.tone === 'busy'}>
              Synchroniser
            </ActionButton>
          ) : (
            <ActionButton variant="primary" onClick={sync.connect} disabled={sync.connecting}>
              {sync.needsReconnect ? 'Reconnecter' : 'Connecter Google Drive'}
            </ActionButton>
          )}
        </Row>
        <DriveStorageBar className="px-4 py-3" />
        {sync.connected ? (
          <Row label="Dossier SeNote" description="Ne modifie pas ses fichiers à la main.">
            <span className="flex gap-2">
              <ActionButton variant="plain" onClick={() => window.open(sync.folderUrl(), '_blank', 'noopener,noreferrer')}>
                Ouvrir
              </ActionButton>
              <ActionButton variant="plain" onClick={sync.disconnect}>
                Déconnecter
              </ActionButton>
            </span>
          </Row>
        ) : null}
        <Row label="Libérer cet appareil" description={erasing ? 'Les enregistrements audio, l’emploi du temps, les révisions, les examens et les discussions SeNia de cet appareil sont aussi effacés. Ils ne sont pas sur ton Drive.' : 'Efface les cahiers d’ici (ils restent sur ton Drive) et te déconnecte.'}>
          {erasing ? (
            <span className="flex gap-2">
              <ActionButton variant="plain" onClick={() => setErasing(false)}>Annuler</ActionButton>
              <ActionButton variant="destructive" onClick={erase}>Effacer</ActionButton>
            </span>
          ) : (
            <ActionButton variant="plain" icon={Eraser} onClick={() => setErasing(true)}>Effacer</ActionButton>
          )}
        </Row>
      </Group>
    ) : null}
    {info ? (
    <Group footer="Se déconnecter ne supprime pas tes cahiers : ils restent sur cet appareil, invisibles pour les autres comptes.">
      <Row label={info.name} description={info.email !== info.name ? info.email : undefined}>
        {confirming ? (
          <span className="flex gap-2">
            <ActionButton variant="plain" onClick={() => setConfirming(false)}>Annuler</ActionButton>
            <ActionButton variant="destructive" onClick={signOut}>Se déconnecter</ActionButton>
          </span>
        ) : (
          <ActionButton variant="plain" icon={LogOut} onClick={() => setConfirming(true)}>Se déconnecter</ActionButton>
        )}
      </Row>
    </Group>
    ) : null}
    </>
  );
};

const AiSection = () => (
  <Group>
    <Panel>
      <ByokSettings />
    </Panel>
  </Group>
);

const SECTIONS = [
  { id: 'apparence', label: 'Apparence', icon: Palette, render: () => <AppearanceSection /> },
  { id: 'ecriture', label: 'Écriture', icon: PenLine, render: () => <WritingSection /> },
  { id: 'role', label: 'Mon rôle', icon: IdCard, accountOnly: true, render: (p) => <RoleSettings focusCode={p.focus === 'classe'} /> },
  { id: 'niveau', label: 'Mon niveau', icon: GraduationCap, render: () => <LevelSection /> },
  { id: 'tablette', label: 'Tablette', icon: Tablet, nativeOnly: true, schoolOnly: true, render: () => <TabletSection /> },
  { id: 'ia', label: 'Connecte Gemini', icon: Sparkles, aiOnly: true, render: () => <AiSection /> },
  { id: 'compte', label: 'Compte', icon: UserRound, accountOnly: true, render: () => <AccountSection /> },
  { id: 'confidentialite', label: 'Confidentialité', icon: ShieldCheck, publicOnly: true, render: () => <PrivacySection /> },
  { id: 'aide', label: 'Aide', icon: LifeBuoy, render: () => <HelpSection /> },
  { id: 'a-propos', label: 'À propos', icon: Info, render: (p) => <AboutSection {...p} /> },
];

/** Accès direct demandé (ex. « wifi » depuis la barre d'état) → rubrique. « classe » : le code, dans « Mon rôle ». */
const sectionForFocus = (focus) => (focus === 'wifi' ? 'tablette' : focus === 'classe' ? 'role' : SECTIONS.some((s) => s.id === focus) ? focus : null);

/* ── Feuille des Réglages ─────────────────────────────────────────────── */

const SectionList = ({ sections, current, onSelect, wide }) => (
  <nav aria-label="Rubriques des Réglages" className="space-y-0.5 p-3">
    {sections.map((s) => {
      const active = wide && current === s.id;
      return (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelect(s.id)}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left type-body outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            active
              ? 'bg-brand-500/15 font-semibold text-brand-700 dark:bg-brand-400/20 dark:text-brand-200'
              : 'text-ui-label active:bg-ui-fill/15 [@media(hover:hover)]:hover:bg-ui-fill/10'
          )}
        >
          <Icon icon={s.icon} size="bar" className={active ? '' : 'text-ui-label-2'} />
          <span className="flex-1">{s.label}</span>
          {!wide ? <Icon icon={ChevronRight} size="menu" className="text-ui-label-3" /> : null}
        </button>
      );
    })}
  </nav>
);

/**
 * Réglages (spec section 6) : une feuille qui occupe presque tout l'écran,
 * au-dessus d'un voile sombre.
 * - Paysage : rubriques à gauche, contenu à droite.
 * - Portrait : la liste, puis la rubrique glisse depuis la droite (flèche retour).
 * La rubrique Tablette n'existe que dans l'application tablette.
 */
const SettingsDialog = ({
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  focusSection,
  hideTrigger = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  // Clé personnelle : toujours en édition publique ; à l'école, dès que SeNia y est ouvert à un compte connecté.
  const signedIn = Boolean(useAuth().user);
  const seniaOpen = useSeniaEnabled();
  const ownAi = isPublicEdition() || (signedIn && seniaOpen);
  const sections = SECTIONS.filter((s) => (!s.nativeOnly || isNativeApp()) && (!s.schoolOnly || isSchoolEdition()) && (!s.publicOnly || !isSchoolEdition()) && (!s.accountOnly || isSupabaseConfigured) && (!s.aiOnly || ownAi));
  const [current, setCurrent] = useState(null);

  // À l'ouverture : la rubrique demandée, sinon Apparence en paysage, la liste en portrait.
  useEffect(() => {
    if (!open) return;
    const target = sectionForFocus(focusSection);
    setCurrent(sections.some((s) => s.id === target) ? target : wide ? 'apparence' : null);
  }, [open, focusSection]); // eslint-disable-line react-hooks/exhaustive-deps

  // Passage en paysage sans rubrique ouverte : afficher la première.
  useEffect(() => {
    if (wide && !current) setCurrent('apparence');
  }, [wide, current]);

  const section = sections.find((s) => s.id === current) || null;
  const close = () => setOpen(false);

  const detail = section ? (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-1 px-2">
        {!wide ? (
          <IconButton icon={ChevronLeft} label="Revenir aux rubriques" onClick={() => setCurrent(null)} />
        ) : null}
        <h2 className={cn('type-headline', wide && 'px-4')}>{section.label}</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-2 sm:px-6">
        {section.render({ onClose: close, focus: focusSection })}
      </div>
    </div>
  ) : null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      {!hideTrigger ? (
        <DialogPrimitive.Trigger asChild>
          {trigger || <IconButton icon={Settings} label="Réglages" />}
        </DialogPrimitive.Trigger>
      ) : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[92dvh] w-full max-w-[60rem] flex-col overflow-hidden rounded-t-[1.75rem] bg-ui-canvas text-ui-label outline-none',
            'shadow-[0_-8px_40px_rgb(0_0_0/0.25)] duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom motion-reduce:data-[state=open]:slide-in-from-bottom-0'
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-ui-separator/60 bg-[hsl(var(--ui-panel))] px-2">
            <DialogPrimitive.Title className="px-3 type-headline">Réglages</DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <IconButton icon={X} label="Fermer les Réglages" />
            </DialogPrimitive.Close>
          </div>

          {wide ? (
            <div className="flex min-h-0 flex-1">
              <div className="w-64 shrink-0 overflow-y-auto border-r border-ui-separator/60 bg-[hsl(var(--ui-panel))]">
                <SectionList sections={sections} current={current} onSelect={setCurrent} wide />
              </div>
              <div className="min-w-0 flex-1">{detail}</div>
            </div>
          ) : (
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <SectionList sections={sections} current={current} onSelect={setCurrent} wide={false} />
              <AnimatePresence initial={false}>
                {section ? (
                  <motion.div
                    key={section.id}
                    className="absolute inset-0 bg-ui-canvas"
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={SPRING}
                  >
                    {detail}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export default SettingsDialog;
