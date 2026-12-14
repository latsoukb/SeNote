import React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';

/** Interrupteur de la refonte : 51 × 31 px dans une zone tactile de 44 px, accent quand il est activé. */
const ToggleSwitch = React.forwardRef(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      'relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full outline-none',
      'transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
      'data-[state=checked]:bg-brand-600 data-[state=unchecked]:bg-ui-fill/30 disabled:cursor-not-allowed disabled:opacity-40',
      // Zone tactile de 44 px autour de l'interrupteur.
      "before:absolute before:-inset-y-1.5 before:-inset-x-1 before:content-['']",
      className
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb className="pointer-events-none block h-[27px] w-[27px] translate-x-[2px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)] transition-transform duration-200 data-[state=checked]:translate-x-[22px] motion-reduce:transition-none" />
  </SwitchPrimitive.Root>
));
ToggleSwitch.displayName = 'ToggleSwitch';

export default ToggleSwitch;
