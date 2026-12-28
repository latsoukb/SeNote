package com.senote.tablet;

import android.app.Activity;
import android.os.Bundle;

/**
 * L'écran d'accueil pendant les heures de cours : ramène SeNote telle qu'elle est ouverte. SeNote n'est pas elle-même
 * l'accueil, car Android en ouvrirait une seconde, et la page en cours disparaîtrait.
 */
public class HomeActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        KioskManager.openSeNote(this);
        finish();
    }
}
