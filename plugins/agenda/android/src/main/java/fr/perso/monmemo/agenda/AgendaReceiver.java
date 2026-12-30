package fr.perso.monmemo.agenda;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Réveillé à 17h30 (lecture), à 18h (notification), et après un redémarrage ou une mise à jour. */
public class AgendaReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        if (AgendaScheduler.ACTION_READ.equals(intent.getAction())) AgendaScheduler.readSoon(c);
        AgendaScheduler.refresh(c);
    }
}
