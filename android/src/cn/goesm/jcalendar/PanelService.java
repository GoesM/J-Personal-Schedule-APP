package cn.goesm.jcalendar;

import android.app.*;
import android.content.*;
import android.net.*;
import android.os.*;
import org.json.*;

// The foreground service owns the ongoing checklist notification. All Git and
// item writes still go through the same WebView and revision checks as the main UI.
public class PanelService extends Service {
  static final int NOTICE=402;
  static final String CHANNEL="planner_checklist";
  static PanelService active;
  static JSONObject snapshot=new JSONObject();
  private final Handler handler=new Handler(Looper.getMainLooper());
  private static final long INTERVAL=15*60*1000L;
  private final Runnable poll=new Runnable() {
    public void run() {
      MainActivity owner=MainActivity.owner;
      if(owner==null) {stopSelf();return;}
      ConnectivityManager cm=getSystemService(ConnectivityManager.class);
      if(!owner.visible && cm.getActiveNetwork()!=null) owner.evaluate("window.androidBackgroundPull?.()");
      handler.postDelayed(this,INTERVAL);
    }
  };
  static boolean enabled(Context c) {
    return c.getSharedPreferences("panel",0).getBoolean("enabled",true);
  }
  static void receive(JSONObject data) {
    snapshot=data;
    if(active!=null) active.update();
    if(QuickPanel.current!=null) QuickPanel.current.draw();
  }
  private Notification notice() {
    PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,QuickPanel.class),
      PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    JSONArray items=snapshot.optJSONArray("today");
    int count=0;
    Notification.InboxStyle lines=new Notification.InboxStyle();
    if(items!=null) for(int i=0;i<items.length();i++) {
      JSONObject item=items.optJSONObject(i);
      if(!item.optBoolean("done")) {
        if(count<5) lines.addLine((item.optString("start")+" "+item.optString("title")).trim());
        count++;
      }
    }
    return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_agenda)
      .setContentTitle("今日待完成 "+count+" 项").setContentText("打开今日与长期清单")
      .setStyle(lines).setContentIntent(open).setOnlyAlertOnce(true).setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true).build();
  }
  public void onCreate() {
    super.onCreate(); active=this;
    getSystemService(NotificationManager.class).createNotificationChannel(
      new NotificationChannel(CHANNEL,"日程快捷清单",NotificationManager.IMPORTANCE_LOW));
    startForeground(NOTICE,notice());handler.postDelayed(poll,INTERVAL);
  }
  void update() {getSystemService(NotificationManager.class).notify(NOTICE,notice());}
  public int onStartCommand(Intent intent,int flags,int id) {return START_NOT_STICKY;}
  public IBinder onBind(Intent i){return null;}
  public void onDestroy(){handler.removeCallbacks(poll);active=null;stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
