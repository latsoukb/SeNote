import React from 'react';
import { motion } from 'framer-motion';
import {
  CalendarClock,
  CalendarDays,
  ClipboardList,
  ShieldCheck,
  Copy,
  Folder,
  Inbox,
  NotebookTabs,
  LogIn,
  LogOut,
  RefreshCw,
  Star,
  Users,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import Logo from '../Logo';
import Icon from '../ui/icon';
import { ExamIcon, LibraryIcon, SeniaIcon } from '../ui/app-icons';
import { Menu, MenuContent, MenuHeader, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { formatRelativeDate } from './LibraryCards';
import SeniaName from '../SeniaName';
import SyncStatus from '../SyncStatus';
import DriveStorageBar from '../drive/DriveStorageBar';
import CrownBadge from '../CrownBadge';
import { useEntitlement } from '../../context/EntitlementContext';

/** Ligne de la barre latérale : 44 px, pastille d'accent quand elle est active. */
const SidebarRow = React.forwardRef(
  ({ icon, iconStyle, label, active, badge, count, onClick, className, children, ...props }, ref) => (
    <motion.button
      ref={ref}
      type="button"
      whileTap={{ scale: PRESS_SCALE + 0.03 }}
      transition={SPRING_PRESS}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-11 w-full select-none items-center gap-3 rounded-xl px-3 text-left type-callout outline-none',
        'transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500',
        active
          ? 'bg-brand-500/15 font-semibold text-brand-700 dark:bg-brand-400/20 dark:text-brand-200'
          : 'text-ui-label active:bg-ui-fill/15 [@media(hover:hover)]:hover:bg-ui-fill/10',
        className
      )}
      {...props}
    >
      {children || (
        <>
          <Icon icon={icon} size="bar" style={iconStyle} className={active ? '' : 'text-ui-label-2'} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {badge ? (
            <span className="min-w-6 rounded-full bg-ui-destructive px-1.5 text-center type-caption font-bold leading-5 text-white">
              {badge}
            </span>
          ) : count ? (
            <span className="type-footnote tabular-nums text-ui-label-2">{count}</span>
          ) : null}
        </>
      )}
    </motion.button>
  )
);
SidebarRow.displayName = 'SidebarRow';

const GroupTitle = ({ children }) => (
  <p className="px-3 pb-1 pt-5 type-footnote font-semibold text-ui-label-2">{children}</p>
);

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

/** Bloc du compte (édition publique) : photo, nom du compte Google et mention Premium. */
const AccountBlock = ({ name, email, avatarUrl }) => {
  const [broken, setBroken] = React.useState(false);
  const { premium, tier } = useEntitlement();
  return (
    <div
      className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5"
      aria-label={`Compte de ${name}${premium ? ', Premium' : ''}`}
    >
      {avatarUrl && !broken ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="h-8 w-8 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ui-fill/20 type-caption font-semibold text-ui-label">
          {initials(name)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate type-callout font-medium text-ui-label">{name}</span>
          {premium ? (
            <span className="inline-flex shrink-0 items-center gap-1 type-caption font-semibold text-ui-label">
              <CrownBadge tier={tier} size={12} decorative />
              Premium
            </span>
          ) : null}
        </span>
        {email && email !== name ? (
          <span className="block truncate type-caption text-ui-label-2">{email}</span>
        ) : null}
      </span>
    </div>
  );
};

/**
 * Bloc de l'élève (bas de la barre latérale) : le seul endroit où le code
 * appareil apparaît dans la bibliothèque (spec section 2).
 */
const StudentBlock = ({ student, deviceCode, syncing, lastSyncAt, onSync, onLogout, onLogin }) => {
  if (!student) {
    return <SidebarRow icon={LogIn} label="Messages de ma classe" onClick={onLogin} />;
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(deviceCode);
      toast.success('Code copié', { description: deviceCode });
    } catch {
      toast.error('Copie impossible', { description: `Code : ${deviceCode}` });
    }
  };

  return (
    <Menu>
      <MenuTrigger asChild>
        <SidebarRow aria-label={`Compte de ${student.displayName}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ui-fill/20 type-caption font-semibold text-ui-label">
            {initials(student.displayName)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate type-callout font-medium text-ui-label">
              {student.displayName}
            </span>
            <span className="block truncate type-caption text-ui-label-2">
              {syncing ? 'Synchronisation…' : `Code ${deviceCode}`}
            </span>
          </span>
        </SidebarRow>
      </MenuTrigger>
      <MenuContent side="top" align="start" className="w-[16rem]">
        <MenuHeader className="pb-0">Code de cette tablette</MenuHeader>
        <p className="px-3 pb-1 font-mono text-2xl font-semibold tracking-[0.18em] text-ui-label">
          {deviceCode}
        </p>
        <MenuItem icon={Copy} onSelect={copyCode}>
          Copier le code
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={RefreshCw} disabled={syncing} onSelect={onSync}>
          <span className="block">Synchroniser</span>
          <span className="block type-caption text-ui-label-2">
            {lastSyncAt ? `Dernière synchro ${formatRelativeDate(lastSyncAt)}` : 'Jamais synchronisé'}
          </span>
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={LogOut} onSelect={onLogout}>
          Se déconnecter
        </MenuItem>
      </MenuContent>
    </Menu>
  );
};

/**
 * Barre latérale de la bibliothèque (spec section 2) :
 * Ma classe · Mes cahiers (dont les dossiers) · élève · Corbeille.
 */
const LibrarySidebar = ({
  view,
  onNavigate,
  folders,
  newCount,
  deadlineCount,
  showClass,
  showDeadlines,
  showSenia,
  showStudy,
  showDevoirs,
  devoirsBadge,
  showAdmin,
  adminBadge,
  showExams,
  showFriends,
  friendsBadge,
  planningBadge,
  trashCount,
  student,
  account,
  onItAdminTap,
}) => (
  <nav className="flex h-full min-h-0 flex-col" aria-label="Navigation principale">
    <div className="flex h-14 shrink-0 items-center px-5">
      <Logo size="sm" onItAdminTap={onItAdminTap} />
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      {showClass ? <GroupTitle>Ma classe</GroupTitle> : null}
      {showClass ? (
        <SidebarRow
          icon={Inbox}
          label="Réception"
          badge={newCount > 0 ? newCount : null}
          active={view === 'inbox'}
          onClick={() => onNavigate('inbox')}
        />
      ) : null}
      {showDeadlines ? (
        <SidebarRow
          icon={CalendarClock}
          label="Échéances"
          badge={deadlineCount > 0 ? deadlineCount : null}
          active={view === 'deadlines'}
          onClick={() => onNavigate('deadlines')}
        />
      ) : null}
      {showDevoirs ? (
        <SidebarRow
          icon={ClipboardList}
          label="Devoirs"
          badge={devoirsBadge > 0 ? devoirsBadge : null}
          active={view === 'devoirs'}
          onClick={() => onNavigate('devoirs')}
        />
      ) : null}
      {showAdmin ? (
        <SidebarRow
          icon={ShieldCheck}
          label="Administration"
          badge={adminBadge > 0 ? adminBadge : null}
          active={view === 'admin'}
          onClick={() => onNavigate('admin')}
        />
      ) : null}
      {showSenia ? (
        <SidebarRow
          icon={SeniaIcon}
          label={<SeniaName />}
          active={view === 'senia'}
          onClick={() => onNavigate('senia')}
        />
      ) : null}

      {showFriends ? (
        <SidebarRow
          icon={Users}
          label="Amis"
          badge={friendsBadge > 0 ? friendsBadge : null}
          active={view === 'friends'}
          onClick={() => onNavigate('friends')}
        />
      ) : null}

      <div className="pt-4">
        <SidebarRow
          icon={LibraryIcon}
          label="Bibliothèque"
          active={view === 'bibliotheque'}
          onClick={() => onNavigate('bibliotheque')}
        />
        {showStudy ? (
          <SidebarRow icon={CalendarDays} label="Emploi du temps" badge={planningBadge > 0 ? planningBadge : null} active={view === 'planning'} onClick={() => onNavigate('planning')} />
        ) : null}
        {showExams ? (
          <SidebarRow icon={ExamIcon} label="Examens" active={view === 'examens'} onClick={() => onNavigate('examens')} />
        ) : null}
      </div>

      <GroupTitle>Mes cahiers</GroupTitle>
      <SidebarRow
        icon={NotebookTabs}
        label="Tous les cahiers"
        active={view === 'all'}
        onClick={() => onNavigate('all')}
      />
      <SidebarRow
        icon={Star}
        label="Favoris"
        active={view === 'pinned'}
        onClick={() => onNavigate('pinned')}
      />
      {folders.map((f) => (
        <SidebarRow
          key={f.id}
          icon={Folder}
          iconStyle={{ color: f.color, fill: `${f.color}33` }}
          label={f.name}
          active={view === f.id}
          onClick={() => onNavigate(f.id)}
          style={f.depth ? { paddingLeft: `${0.75 + f.depth * 0.9}rem` } : undefined}
        />
      ))}
    </div>
    <div className="shrink-0 space-y-0.5 border-t border-ui-separator/70 px-3 py-2">
      {student ? <StudentBlock {...student} /> : account ? (
        <>
          <AccountBlock {...account} />
          <DriveStorageBar />
          <SyncStatus />
        </>
      ) : null}
      <SidebarRow
        icon={Trash2}
        label="Corbeille"
        count={trashCount > 0 ? trashCount : null}
        active={view === 'trash'}
        onClick={() => onNavigate('trash')}
      />
    </div>
  </nav>
);

export default LibrarySidebar;
