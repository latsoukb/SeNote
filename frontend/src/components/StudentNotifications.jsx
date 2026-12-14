import React, { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Prévient l'élève qu'un envoi du professeur est arrivé : une notification
 * (centrée en bas) avec « Voir », qui ouvre la Réception. La Réception garde
 * ensuite son badge dans la barre latérale tant que l'envoi n'est pas lu.
 * L'ancienne bannière pleine largeur, posée en haut, a été retirée à la refonte :
 * elle recouvrait les barres et répétait la notification et le badge.
 */
const StudentNotifications = () => {
  const navigate = useNavigate();

  const openReception = useCallback(() => {
    navigate('/?view=reception');
  }, [navigate]);

  useEffect(() => {
    const onNew = (e) => {
      const items = e.detail?.items || [];
      if (!items.length) return;
      const first = items[0];
      toast(
        items.length > 1 ? `${items.length} nouveaux messages de ton professeur` : 'Nouveau message de ton professeur',
        {
          id: 'new-communications',
          description: `${first.teacherName} · ${first.title || first.body?.slice(0, 40)}`,
          duration: 10000,
          icon: <Bell size={16} aria-hidden="true" className="text-brand-600" />,
          action: { label: 'Voir', onClick: openReception },
        }
      );
    };
    window.addEventListener('senote:new-communications', onNew);
    return () => window.removeEventListener('senote:new-communications', onNew);
  }, [openReception]);

  return null;
};

export default StudentNotifications;
