package fr.perso.monmemo.agenda;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONException;

/** Ce que l'appli (www/app.js) peut demander au module : préparer les notifications, ou tout arrêter. */
@CapacitorPlugin(name = "AgendaBackground")
public class AgendaBackgroundPlugin extends Plugin {

    @Override
    public void load() {
        Intent i = getActivity().getIntent();
        // Rouverte depuis les applis récentes, l'appli reçoit de nouveau la notification touchée la fois d'avant.
        if (i != null && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) openDay(i);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        openDay(intent);
    }

    private void openDay(Intent i) {
        String day = i.getStringExtra(AgendaNotifier.EXTRA_DAY);
        if (!AgendaNotifier.ACTION_OPEN.equals(i.getAction()) || day == null) return;
        i.removeExtra(AgendaNotifier.EXTRA_DAY);
        // true : gardé jusqu'à ce que la page soit prête à le recevoir.
        notifyListeners("openDay", new JSObject().put("day", day), true);
    }

    @PluginMethod
    public void plan(PluginCall call) {
        try {
            AgendaScheduler.replacePlan(context(), new JSONArray(call.getString("plan", "")));
            call.resolve();
        } catch (JSONException e) {
            call.reject("plan illisible");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        AgendaScheduler.stop(context());
        context().getSystemService(NotificationManager.class).cancel(AgendaNotifier.TAG, AgendaNotifier.ID);
        call.resolve();
    }

    private Context context() {
        return getContext().getApplicationContext();
    }
}
