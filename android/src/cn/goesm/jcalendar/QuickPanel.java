package cn.goesm.jcalendar;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.view.*;
import android.widget.*;
import org.json.*;

public class QuickPanel extends Activity {
  static QuickPanel current;
  private LinearLayout rows;
  private Button today,longList;
  private boolean showLong, waiting;
  private int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
  public void onCreate(Bundle state) {
    super.onCreate(state);
    if(MainActivity.owner==null) {startActivity(new Intent(this,MainActivity.class));finish();return;}
    setTitle("日程清单");
    LinearLayout body=new LinearLayout(this);body.setOrientation(1);body.setPadding(dp(16),dp(8),dp(16),dp(12));
    LinearLayout tabs=new LinearLayout(this);body.addView(tabs);
    today=new Button(this);longList=new Button(this);
    today.setText("今日");longList.setText("长期 TODO");tabs.addView(today);tabs.addView(longList);
    today.setOnClickListener(v->{showLong=false;draw();});longList.setOnClickListener(v->{showLong=true;draw();});
    ScrollView scroll=new ScrollView(this);body.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
    rows=new LinearLayout(this);rows.setOrientation(1);scroll.addView(rows);
    Button close=new Button(this);close.setText("收起");close.setOnClickListener(v->finish());body.addView(close);
    setContentView(body);
    getWindow().setLayout(Math.min(dp(440),getResources().getDisplayMetrics().widthPixels-dp(24)),
      Math.min(dp(540),Math.round(getResources().getDisplayMetrics().heightPixels*.78f)));
    setFinishOnTouchOutside(true);
  }
  protected void onResume(){super.onResume();if(rows!=null){current=this;draw();if(MainActivity.owner!=null)MainActivity.owner.evaluate("window.androidPanelRefresh?.()");}}
  protected void onPause(){if(current==this) current=null;super.onPause();}
  void result(String error){waiting=false;if(!error.isEmpty())Toast.makeText(this,error,Toast.LENGTH_SHORT).show();draw();}
  void draw() {
    today.setEnabled(showLong);longList.setEnabled(!showLong);rows.removeAllViews();
    JSONArray list=PanelService.snapshot.optJSONArray(showLong?"long":"today");
    if(list==null || list.length()==0){TextView empty=new TextView(this);empty.setText(showLong?"暂无长期 TODO":"今天没有安排");rows.addView(empty);return;}
    for(int i=0;i<list.length();i++) {
      JSONObject item=list.optJSONObject(i);CheckBox box=new CheckBox(this);
      String time=item.optString("start");
      String prefix=showLong?item.optString("ddl"):time.isEmpty()?"TODO":time+"–"+item.optString("end");
      box.setText((prefix+"  "+item.optString("title")).trim());box.setMinHeight(dp(48));
      box.setChecked(item.optBoolean("done"));box.setEnabled(!waiting && !item.optBoolean("conflict"));
      rows.addView(box);
      box.setOnClickListener(v->{
        MainActivity owner=MainActivity.owner;if(owner==null){finish();return;}
        JSONObject command=new JSONObject();
        try{command.put("type","toggle").put("id",item.getString("id")).put("revision",item.getString("revision")).put("done",box.isChecked());}
        catch(JSONException e){draw();return;}
        waiting=true;draw();owner.evaluate("window.androidPanelToggle("+command.toString()+")");
      });
    }
  }
}
