import React from 'react';
import { cn } from '@/lib/utils';

/** Un choix parmi quelques-uns, sur une ligne. */
const Segmented = ({ value, onChange, options, label }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-ui-fill/15 p-0.5">
    {options.map((o) => {
      const on = value === o.id;
      return (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-10 select-none rounded-full px-4 type-footnote font-semibold outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500',
            on ? 'bg-[hsl(var(--ui-surface))] text-ui-label shadow-[0_1px_3px_rgb(0_0_0/0.18)]' : 'text-ui-label-2'
          )}
        >
          {o.label}
        </button>
      );
    })}
  </div>
);

export default Segmented;
