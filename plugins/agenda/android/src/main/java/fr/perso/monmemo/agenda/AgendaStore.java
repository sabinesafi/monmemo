package fr.perso.monmemo.agenda;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Ce que le module garde dans le téléphone, et l'agenda enregistré par l'appli. */
final class AgendaStore {

    // Rangement du plugin Capacitor Preferences, et clé de l'agenda (KEY_AGENDA dans www/app.js).
    private static final String APP_FILE = "CapacitorStorage";
    private static final String APP_KEY = "monmemo-agenda";
    // Notifications des prochains soirs, préparées par MM.agendaPlan (www/logic.js).
    private static final String OWN_FILE = "monmemo-agenda-notifications";
    private static final String OWN_KEY = "plan";
    private static final String SHOWN_KEY = "derniere"; // heure prévue de la dernière notification affichée

    private AgendaStore() {}

    private static SharedPreferences app(Context c) {
        return c.getSharedPreferences(APP_FILE, Context.MODE_PRIVATE);
    }

    private static SharedPreferences own(Context c) {
        return c.getSharedPreferences(OWN_FILE, Context.MODE_PRIVATE);
    }

    static String agenda(Context c) {
        return app(c).getString(APP_KEY, null);
    }

    static void setAgenda(Context c, String raw) {
        app(c).edit().putString(APP_KEY, raw).commit();
    }

    /** Adresse de l'agenda, ou null s'il n'y en a pas. */
    static String url(String agenda) {
        if (agenda == null) return null;
        try {
            String url = new JSONObject(agenda).optString("url", "");
            return url.startsWith("https://") ? url : null;
        } catch (JSONException e) {
            return null;
        }
    }

    static JSONArray plan(Context c) {
        try {
            return new JSONArray(own(c).getString(OWN_KEY, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void setPlan(Context c, JSONArray plan) {
        own(c).edit().putString(OWN_KEY, plan.toString()).commit();
    }

    static long lastShown(Context c) {
        return own(c).getLong(SHOWN_KEY, 0);
    }

    static void setLastShown(Context c, long at) {
        own(c).edit().putLong(SHOWN_KEY, at).commit();
    }

    static void clear(Context c) {
        own(c).edit().clear().commit();
    }
}
