package cn.goesm.jcalendar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.Icon;
import android.net.ConnectivityManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

// This service owns the ongoing checklist notification. The WebView shares the
// foreground sync queue, active profile and revision checks with the quick sheet.
public class PanelService extends Service {
  static final int NOTICE = 402;
  static final String CHANNEL = "planner_checklist";
  static PanelService active;
  static JSONObject snapshot = new JSONObject();
  private final Handler handler = new Handler(Looper.getMainLooper());
  private static final long INTERVAL = 15 * 60 * 1000L;
  private final Runnable poll = new Runnable() {
    public void run() {
      MainActivity owner = MainActivity.owner;
      if (owner == null) { stopSelf(); return; }
      ConnectivityManager cm = getSystemService(ConnectivityManager.class);
      if (!owner.visible && cm.getActiveNetwork() != null) owner.evaluate("window.androidBackgroundPull?.()");
      handler.postDelayed(this, INTERVAL);
    }
  };

  static boolean enabled(Context c) {
    return c.getSharedPreferences("panel", 0).getBoolean("enabled", true);
  }

  static void receive(JSONObject data) {
    snapshot = data;
    if (active != null) active.update();
    if (QuickPanel.current != null) QuickPanel.current.draw();
  }

  static int personaIcon(Context context, JSONObject data) {
    String persona = data.optString("persona", "ISTJ");
    if (!persona.matches("[EI][NS][TF][JP]")) return context.getApplicationInfo().icon;
    int id = context.getResources().getIdentifier("icon_" + persona.toLowerCase(Locale.ROOT), "mipmap", context.getPackageName());
    return id == 0 ? context.getApplicationInfo().icon : id;
  }

  static int completed(JSONArray items) {
    int done = 0;
    if (items != null) for (int i = 0; i < items.length(); i++) {
      JSONObject item = items.optJSONObject(i);
      if (item != null && item.optBoolean("done")) done++;
    }
    return done;
  }

  // Use system notification layouts and colors for dark mode and lock-screen privacy.
  private static CharSequence line(JSONObject item) {
    String start = item.optString("start");
    String prefix = start.isEmpty() ? "TODO" : start + "–" + item.optString("end");
    SpannableStringBuilder text = new SpannableStringBuilder(prefix);
    text.setSpan(new StyleSpan(Typeface.BOLD), 0, prefix.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    text.append("  ");
    if (item.optBoolean("important")) text.append("重要 · ");
    return text.append(item.optString("title"));
  }

  private Notification notice() {
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, QuickPanel.class),
      PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    JSONArray today = snapshot.optJSONArray("today"), longList = snapshot.optJSONArray("long");
    int total = today == null ? 0 : today.length(), finished = completed(today), pending = total - finished;
    int longPending = longList == null ? 0 : longList.length() - completed(longList);
    String title = today == null ? "日程清单" : total == 0 ? "今天没有安排"
      : pending == 0 ? "今日安排已全部完成" : "今日待完成 " + pending + " 项";
    String summary = total == 0 ? "" : "已完成 " + finished + "/" + total;
    if (longPending > 0) summary += (summary.isEmpty() ? "" : " · ") + "长期待办 " + longPending + " 项";
    // Only the expanded notification includes task titles; the compact preview
    // keeps personal item text out of the collapsed shade and heads-up view.
    String preview = summary.isEmpty() ? "查看今日与长期清单" : summary;
    Notification.InboxStyle inbox = new Notification.InboxStyle().setBigContentTitle(title);
    int shown = 0;
    if (today != null) for (int i = 0; i < today.length() && shown < 5; i++) {
      JSONObject item = today.optJSONObject(i);
      if (item == null || item.optBoolean("done")) continue;
      inbox.addLine(line(item));
      shown++;
    }
    if (!summary.isEmpty()) inbox.setSummaryText(summary);

    Notification.Builder builder = new Notification.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_menu_agenda)
      .setLargeIcon(Icon.createWithResource(this, personaIcon(this, snapshot)))
      .setColor(QuickPanel.TEAL)
      .setContentTitle(title).setContentText(preview).setContentIntent(open)
      .setOnlyAlertOnce(true).setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true);
    if (shown > 0) builder.setStyle(inbox);
    return builder.build();
  }

  @Override public void onCreate() {
    super.onCreate();
    active = this;
    getSystemService(NotificationManager.class).createNotificationChannel(
      new NotificationChannel(CHANNEL, "日程快捷清单", NotificationManager.IMPORTANCE_LOW));
    startForeground(NOTICE, notice());
    handler.postDelayed(poll, INTERVAL);
  }
  void update() { getSystemService(NotificationManager.class).notify(NOTICE, notice()); }
  @Override public int onStartCommand(Intent intent, int flags, int id) { return START_NOT_STICKY; }
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public void onDestroy() {
    handler.removeCallbacks(poll);
    active = null;
    stopForeground(STOP_FOREGROUND_REMOVE);
    super.onDestroy();
  }
}
