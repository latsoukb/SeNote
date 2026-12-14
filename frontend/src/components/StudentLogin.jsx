import React, { useState } from 'react';
import { Send, WifiOff } from 'lucide-react';
import Logo from './Logo';
import ActionButton from './ui/action-button';
import Icon from './ui/icon';
import { useStudentClass } from '../context/StudentClassContext';

/** Première étape de « Ma classe » : l'élève donne son prénom pour demander son inscription. */
const StudentLogin = () => {
  const { setupStudent, syncNow, syncConfigured } = useStudentClass();
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setupStudent(name);
    await syncNow();
    setSubmitting(false);
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-ui-label">
      <Logo size="lg" className="mb-8" />
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div>
          <label htmlFor="stu-name" className="mb-1.5 block type-footnote font-semibold text-ui-label-2">
            Ton prénom
          </label>
          <input
            id="stu-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Amadou"
            required
            autoFocus
            autoComplete="given-name"
            className="h-12 w-full rounded-xl bg-ui-surface px-3 type-body text-ui-label shadow-[0_0_0_0.5px_hsl(var(--ui-separator))] outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
          />
          <p className="mt-2 type-footnote text-ui-label-2">
            Ensuite, ton code de tablette s’affiche : montre-le à ton professeur, sur cette tablette.
          </p>
        </div>
        {!syncConfigured ? (
          <p className="flex items-start gap-2 rounded-2xl bg-amber-500/10 px-4 py-3 type-footnote text-amber-800 dark:text-amber-200">
            <Icon icon={WifiOff} size="menu" className="mt-0.5" />
            Le serveur de synchronisation n’est pas configuré sur cette installation.
          </p>
        ) : null}
        <ActionButton
          type="submit"
          variant="primary"
          icon={Send}
          className="w-full"
          disabled={submitting || !name.trim()}
        >
          {submitting ? 'Envoi…' : 'Demander mon inscription'}
        </ActionButton>
      </form>
    </div>
  );
};

export default StudentLogin;
