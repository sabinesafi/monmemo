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

    static final int JOB_REGULAR = 7301;
    static final int JOB_BEFORE_EVENING = 7302;
    static final int JOB_AGAIN = 7303;
    // Le lien de Proton peut donner une copie ancienne, refaite seulement après la lecture : on relit une 2e fois.
    private static final long AGAIN_DELAY = 2 * 60 * 1000L;
    private static final long EVERY = 3 * 60 * 60 * 1000L;
    // Une lecture de plus, peu avant la notification de 18h.
    private static final int READ_HOUR = 17;
    private static final int READ_MINUTE = 30;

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
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        jobs.cancel(JOB_REGULAR);
        jobs.cancel(JOB_BEFORE_EVENING);
        jobs.cancel(JOB_AGAIN);
    }

    private static void showDue(Context c, long now) {
        JSONArray plan = AgendaStore.plan(c), rest = new JSONArray();
        for (int i = 0; i < plan.length(); i++) {
            JSONObject n = plan.optJSONObject(i);
            if (n == null) continue;
            if (n.optLong("at") > now) rest.put(n);
            // Téléphone éteint à 18h : affichée au réveil, tant que le jour annoncé n'a pas commencé.
            else if (n.optLong("until") > now) AgendaNotifier.show(c, n);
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
        wake(c, alarms, nextRead(System.currentTimeMillis()), ACTION_READ);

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

    static long nextRead(long now) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(now);
        k.set(Calendar.HOUR_OF_DAY, READ_HOUR);
        k.set(Calendar.MINUTE, READ_MINUTE);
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

    static void readAgain(Context c) {
        c.getSystemService(JobScheduler.class).schedule(job(c, JOB_AGAIN).setMinimumLatency(AGAIN_DELAY).build());
    }

    private static JobInfo.Builder job(Context c, int id) {
        return new JobInfo.Builder(id, new ComponentName(c, AgendaReadJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
    }

    private static PendingIntent pending(Context c, String action) {
        Intent i = new Intent(c, AgendaReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
