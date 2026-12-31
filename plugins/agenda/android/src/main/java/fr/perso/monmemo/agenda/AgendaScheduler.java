package fr.perso.monmemo.agenda;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** Programme les relectures de l'agenda et les notifications de 18h. */
final class AgendaScheduler {

    static final String ACTION_NOTIFY = "fr.perso.monmemo.agenda.NOTIFIER";
    static final String ACTION_READ = "fr.perso.monmemo.agenda.LIRE";
    static final String ACTION_READ_AGAIN = "fr.perso.monmemo.agenda.RELIRE";

    static final int JOB_REGULAR = 7301;
    static final int JOB_BEFORE_EVENING = 7302;
    private static final long EVERY = 3 * 60 * 60 * 1000L;
    // Deux lectures de plus avant la notification de 18h : le lien de Proton peut donner une copie ancienne, refaite
    // seulement après une lecture. Deux alarmes, car une simple tâche différée peut attendre des heures, téléphone en
    // veille. Au moins 10 minutes entre deux alarmes : en veille, d'anciens Android n'en laissent pas passer plus.
    private static final int READ_HOUR = 17;
    private static final int READ_MINUTE = 30;
    private static final int READ_AGAIN_MINUTE = 45;

    private AgendaScheduler() {}

    /** Nouvelles notifications prévues : celle qui devait déjà être affichée l'est d'abord. */
    static synchronized void replacePlan(Context c, JSONArray plan) {
        showDue(c, System.currentTimeMillis());
        AgendaStore.setPlan(c, plan);
        arm(c);
    }

    /** Affiche ce qui doit l'être, puis programme la suite. Sans effet s'il n'y a pas d'agenda. */
    static synchronized void refresh(Context c) {
        showDue(c, System.currentTimeMillis());
        arm(c);
    }

    static synchronized void stop(Context c) {
        AgendaStore.clear(c);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        alarms.cancel(pending(c, ACTION_NOTIFY));
        alarms.cancel(pending(c, ACTION_READ));
        alarms.cancel(pending(c, ACTION_READ_AGAIN));
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        jobs.cancel(JOB_REGULAR);
        jobs.cancel(JOB_BEFORE_EVENING);
    }

    private static void showDue(Context c, long now) {
        // Agenda retiré sans que l'appli ait pu le dire au module.
        if (AgendaStore.url(AgendaStore.agenda(c)) == null) return;
        JSONArray plan = AgendaStore.plan(c), rest = new JSONArray();
        for (int i = 0; i < plan.length(); i++) {
            JSONObject n = plan.optJSONObject(i);
            if (n == null) continue;
            long at = n.optLong("at");
            if (at > now) rest.put(n);
            // Une lecture à cheval sur 18h peut redonner le résumé qui vient d'être affiché.
            else if (at <= AgendaStore.lastShown(c)) continue;
            // Téléphone éteint à 18h : affichée au réveil, tant que le jour annoncé n'a pas commencé.
            else if (n.optLong("until") > now) {
                AgendaNotifier.show(c, n);
                AgendaStore.setLastShown(c, at);
            }
        }
        if (rest.length() != plan.length()) AgendaStore.setPlan(c, rest);
    }

    private static void arm(Context c) {
        if (AgendaStore.url(AgendaStore.agenda(c)) == null) return;
        AgendaNotifier.createChannel(c);
        JSONArray plan = AgendaStore.plan(c);
        long next = Long.MAX_VALUE;
        for (int i = 0; i < plan.length(); i++) next = Math.min(next, plan.optJSONObject(i).optLong("at"));
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (next == Long.MAX_VALUE) alarms.cancel(pending(c, ACTION_NOTIFY));
        else wake(c, alarms, next, ACTION_NOTIFY);
        long now = System.currentTimeMillis();
        wake(c, alarms, nextRead(now, READ_MINUTE), ACTION_READ);
        wake(c, alarms, nextRead(now, READ_AGAIN_MINUTE), ACTION_READ_AGAIN);

        // Déjà programmée : ne pas la remplacer, cela ferait repartir les 3 heures de zéro.
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(JOB_REGULAR) == null) {
            jobs.schedule(job(c, JOB_REGULAR).setPeriodic(EVERY).setPersisted(true).build());
        }
    }

    /** À l'heure dite, même en veille : une alarme « à peu près » peut arriver une heure plus tard, donc après 18h. */
    private static void wake(Context c, AlarmManager alarms, long when, String action) {
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending(c, action));
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending(c, action));
    }

    private static long nextRead(long now, int minute) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(now);
        k.set(Calendar.HOUR_OF_DAY, READ_HOUR);
        k.set(Calendar.MINUTE, minute);
        k.set(Calendar.SECOND, 0);
        k.set(Calendar.MILLISECOND, 0);
        if (k.getTimeInMillis() <= now) k.add(Calendar.DAY_OF_MONTH, 1);
        return k.getTimeInMillis();
    }

    /** Lit l'agenda dès que le réseau est disponible. */
    static void readSoon(Context c) {
        if (AgendaStore.url(AgendaStore.agenda(c)) == null) return;
        JobInfo.Builder b = job(c, JOB_BEFORE_EVENING);
        // « Urgent » : lancé même si le téléphone est en veille profonde.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setExpedited(true);
        c.getSystemService(JobScheduler.class).schedule(b.build());
    }

    private static JobInfo.Builder job(Context c, int id) {
        return new JobInfo.Builder(id, new ComponentName(c, AgendaReadJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
    }

    private static PendingIntent pending(Context c, String action) {
        Intent i = new Intent(c, AgendaReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
