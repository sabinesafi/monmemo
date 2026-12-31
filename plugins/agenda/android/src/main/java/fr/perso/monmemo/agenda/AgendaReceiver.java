package fr.perso.monmemo.agenda;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Réveillé à 17h30 et 17h45 (lecture), à 18h (notification), et après un redémarrage, une mise à jour ou un changement de fuseau. */
public class AgendaReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = intent.getAction();
        // Nouveau fuseau : seule une lecture recalcule les notifications déjà prévues, pour 18h à la nouvelle heure.
        boolean read = AgendaScheduler.ACTION_READ.equals(action)
            || AgendaScheduler.ACTION_READ_AGAIN.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action);
        if (read) AgendaScheduler.readSoon(c);
        AgendaScheduler.refresh(c);
    }
}
