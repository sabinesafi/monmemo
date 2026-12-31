package fr.perso.monmemo.agenda;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import org.json.JSONArray;
import org.json.JSONObject;

/** Affiche une notification préparée par MM.agendaPlan (www/logic.js). */
final class AgendaNotifier {

    private static final String CHANNEL = "agenda";
    static final String ACTION_OPEN = "fr.perso.monmemo.agenda.OUVRIR";
    static final String EXTRA_DAY = "agendaDay";
    // Repère et numéro à part de ceux des rappels de tâches : une notification remplace celle de la veille.
    static final String TAG = "agenda";
    static final int ID = 1;

    private AgendaNotifier() {}

    /**
     * Catégorie « Agenda » dans les réglages d'Android ; sans effet si elle existe. Créée ici et non par l'appli : sans
     * elle, Android jette la notification sans rien dire. Bandeau et son muet, comme les rappels (CHANNEL, www/app.js).
     */
    static void createChannel(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel k = new NotificationChannel(CHANNEL, "Agenda", NotificationManager.IMPORTANCE_HIGH);
        k.setDescription("Événements du lendemain et de la semaine, à 18h, en bandeau et sans son");
        k.enableVibration(false);
        k.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        int silence = c.getResources().getIdentifier("silence", "raw", c.getPackageName());
        Uri sound = silence == 0 ? null : Uri.parse("android.resource://" + c.getPackageName() + "/raw/silence");
        k.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        c.getSystemService(NotificationManager.class).createNotificationChannel(k);
    }

    static void show(Context c, JSONObject n) {
        createChannel(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(c, CHANNEL)
            : new Notification.Builder(c);
        Notification.InboxStyle style = new Notification.InboxStyle();
        SpannableStringBuilder summary = new SpannableStringBuilder();
        JSONArray lines = n.optJSONArray("lines");
        for (int i = 0; lines != null && i < lines.length(); i++) {
            JSONArray l = lines.optJSONArray(i);
            if (l == null) continue;
            CharSequence line = line(l.optString(0), l.optString(1));
            style.addLine(line);
            if (summary.length() > 0) summary.append(" · ");
            summary.append(line);
        }
        String foot = n.optString("foot");
        if (!foot.isEmpty()) {
            style.addLine(foot);
            if (summary.length() == 0) summary.append(foot);
        }
        int icon = c.getResources().getIdentifier("ic_stat_monmemo", "drawable", c.getPackageName());
        b.setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_dialog_info)
            .setColor(0xFF3B2BD1)
            .setContentTitle(n.optString("title"))
            .setContentText(summary)
            .setWhen(n.optLong("at"))
            .setShowWhen(true)
            .setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(open(c, n.optString("day")));
        if (summary.length() > 0) b.setStyle(style);
        c.getSystemService(NotificationManager.class).notify(TAG, ID, b.build());
    }

    private static CharSequence line(String bold, String text) {
        SpannableStringBuilder s = new SpannableStringBuilder(bold);
        s.setSpan(new StyleSpan(Typeface.BOLD), 0, bold.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (!bold.isEmpty()) s.append(' ');
        return s.append(text);
    }

    private static PendingIntent open(Context c, String day) {
        Intent launch = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        Intent i = new Intent(ACTION_OPEN)
            .setComponent(launch == null ? null : launch.getComponent())
            .setPackage(c.getPackageName())
            .putExtra(EXTRA_DAY, day)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
