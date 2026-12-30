package fr.perso.monmemo.agenda;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Relit l'agenda sans ouvrir l'appli. En cas d'échec, rien ne change : la dernière copie reste, et la prochaine
 * lecture viendra. Aucun message n'est écrit dans le journal d'Android : le lien donne accès à tout l'agenda.
 */
public class AgendaReadJob extends JobService {

    private static final int TIMEOUT = 20_000;
    private static final int MAX_SIZE = 20 * 1024 * 1024;

    private final Handler main = new Handler(Looper.getMainLooper());
    /** Lectures en cours. Deux peuvent se croiser : chacune est arrêtée à part. Touché seulement par le fil principal. */
    private final Set<JobParameters> running = new HashSet<>();

    @Override
    public boolean onStartJob(JobParameters params) {
        String url = AgendaStore.url(AgendaStore.agenda(this));
        if (url == null) {
            AgendaScheduler.stop(getApplicationContext());
            return false;
        }
        running.add(params);
        new Thread(() -> {
            String text = download(url);
            main.post(() -> {
                if (!running.contains(params)) return;
                if (text == null) finish(params);
                else understand(params, url, text);
            });
        }).start();
        return true;
    }

    /** Connexion perdue ou temps écoulé : Android relancera la lecture. */
    @Override
    public boolean onStopJob(JobParameters params) {
        running.removeIf(p -> p.getJobId() == params.getJobId());
        return true;
    }

    private void understand(JobParameters params, String url, String text) {
        String before = AgendaStore.agenda(this);
        AgendaLogic.run(getApplicationContext(), before, text, System.currentTimeMillis(), result -> {
            if (!running.contains(params)) return;
            // Agenda retiré, changé ou relu par l'appli entre-temps : cette lecture ne compte plus.
            String now = AgendaStore.agenda(this);
            if (result != null && now != null && now.equals(before) && url.equals(AgendaStore.url(now))) keep(result);
            if (result != null && params.getJobId() == AgendaScheduler.JOB_BEFORE_EVENING) AgendaScheduler.readAgain(this);
            finish(params);
        });
    }

    private void finish(JobParameters params) {
        running.remove(params);
        jobFinished(params, false);
    }

    private void keep(String result) {
        try {
            JSONObject o = new JSONObject(result);
            AgendaStore.setAgenda(this, o.getString("store"));
            AgendaScheduler.replacePlan(getApplicationContext(), o.getJSONArray("plan"));
        } catch (JSONException e) {
            // Réponse inattendue : garder la copie précédente.
        }
    }

    private static String download(String url) {
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(url).openConnection();
            http.setConnectTimeout(TIMEOUT);
            http.setReadTimeout(TIMEOUT);
            http.setUseCaches(false);
            if (http.getResponseCode() != 200) return null;
            try (InputStream in = http.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] part = new byte[16 * 1024];
                for (int n; (n = in.read(part)) != -1; ) {
                    out.write(part, 0, n);
                    if (out.size() > MAX_SIZE) return null;
                }
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } catch (IOException | RuntimeException e) {
            return null;
        } finally {
            if (http != null) http.disconnect();
        }
    }
}
