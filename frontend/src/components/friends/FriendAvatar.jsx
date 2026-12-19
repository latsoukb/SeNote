import React from 'react';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { initials } from '../../lib/friends/logic';

/** Visage d'un ami : sa photo, ou ses initiales. `size` en px. */
const FriendAvatar = ({ name, url, size = 40, className }) => (
  <Avatar className={cn('shrink-0', className)} style={{ width: size, height: size }}>
    {url ? <AvatarImage src={url} alt="" referrerPolicy="no-referrer" /> : null}
    <AvatarFallback
      className="bg-brand-500/15 font-semibold text-brand-700 dark:bg-brand-400/20 dark:text-brand-200"
      style={{ fontSize: Math.max(11, Math.round(size * 0.36)) }}
    >
      {initials(name)}
    </AvatarFallback>
  </Avatar>
);

export default FriendAvatar;
