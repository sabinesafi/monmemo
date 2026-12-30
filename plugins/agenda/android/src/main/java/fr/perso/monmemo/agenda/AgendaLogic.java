package fr.perso.monmemo.agenda;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Fait calculer le fichier d'agenda par www/logic.js (MM.agendaBackground), dans une page invisible : les règles
 * (événements récurrents écartés, textes des notifications) restent à un seul endroit, testé par npm test.
 */
final class AgendaLogic {

    interface Done {
        /** result : le texte rendu par MM.agendaBackground, ou null en cas d'échec. */
        void accept(String result);
    }

    private static final long TIMEOUT = 30_000;

    private AgendaLogic() {}

    /** À appeler depuis le fil principal. done est toujours appelé une fois. */
    static void run(Context c, String agenda, String ics, long now, Done done) {
        WebView web;
        String logic;
        try {
            logic = asset(c, "public/logic.js");
            web = new WebView(c);
        } catch (IOException | RuntimeException e) { // WebView en cours de mise à jour, par exemple
            done.accept(null);
            return;
        }
        Handler main = new Handler(Looper.getMainLooper());
        boolean[] over = { false };
        Done once = result -> {
            if (over[0]) return;
            over[0] = true;
            main.removeCallbacksAndMessages(null);
            web.destroy();
            done.accept(result);
        };
        main.postDelayed(() -> once.accept(null), TIMEOUT);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setBlockNetworkLoads(true);
        web.setWebViewClient(
            new WebViewClient() {
                private boolean asked;

                /** Page invisible arrêtée par Android (mémoire) : sans cette réponse, toute l'appli serait arrêtée. */
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    once.accept(null);
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (asked || over[0]) return;
                    asked = true;
                    String call = "MM.agendaBackground(" + JSONObject.quote(agenda) + "," + JSONObject.quote(ics) + "," + now + ")";
                    view.evaluateJavascript(logic + "\n;" + call, value -> once.accept(text(value)));
                }
            }
        );
        web.loadDataWithBaseURL(null, "<!DOCTYPE html><title></title>", "text/html", "utf-8", null);
    }

    /** evaluateJavascript rend un texte entre guillemets, ou « null ». */
    static String text(String value) {
        try {
            JSONArray a = new JSONArray("[" + value + "]");
            return a.isNull(0) ? null : a.getString(0);
        } catch (JSONException e) {
            return null;
        }
    }

    private static String asset(Context c, String path) throws IOException {
        try (InputStream in = c.getAssets().open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] part = new byte[16 * 1024];
            for (int n; (n = in.read(part)) != -1; ) out.write(part, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
