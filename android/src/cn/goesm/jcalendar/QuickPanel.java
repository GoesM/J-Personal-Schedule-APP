package cn.goesm.jcalendar;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StrikethroughSpan;
import android.text.style.TypefaceSpan;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The notification sheet only renders snapshots. The WebView owns edits and revision checks. */
public class QuickPanel extends Activity {
  static QuickPanel current;
  static final int TEAL = 0xff116b5c;
  private static final int PAPER = 0xfffffdf8, INK = 0xff193d35, MUTED = 0xff50665d;
  private static final int MINT = 0xffdcefe2, TRACK = 0xffeef2e9;
  private static final int CORAL = 0xffa13e33, AMBER = 0xff855411;
  private static final int MATCH = -1, WRAP = -2;
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("M月d日 · EEEE", Locale.SIMPLIFIED_CHINESE);

  private LinearLayout rows;
  private ScrollView scroll;
  private TextView dayLabel, progressLabel;
  private ProgressBar progress;
  private ImageView avatar;
  private int iconId;
  private Button today, longList;
  private boolean showLong, waiting, resumed;
  private String deferredError = "";

  private int dp(int value) { return Math.round(getResources().getDisplayMetrics().density * value); }
  private LinearLayout.LayoutParams weighted() { return new LinearLayout.LayoutParams(0, WRAP, 1); }
  private GradientDrawable shape(int color, int radius) {
    GradientDrawable background = new GradientDrawable();
    background.setColor(color);
    background.setCornerRadius(dp(radius));
    return background;
  }
  private RippleDrawable touch(int color, int radius) {
    return new RippleDrawable(ColorStateList.valueOf(0x23116b5c), shape(color, radius), null);
  }
  private TextView label(int size, int color, boolean medium) {
    TextView view = new TextView(this);
    view.setTextSize(size);
    view.setTextColor(color);
    if (medium) view.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
    return view;
  }
  private Button button(String title) {
    Button button = new Button(this);
    button.setText(title);
    button.setTextSize(14);
    button.setTextColor(TEAL);
    button.setAllCaps(false);
    button.setMinWidth(dp(48));
    button.setMinimumWidth(dp(48));
    button.setMinHeight(dp(48));
    button.setMinimumHeight(dp(48));
    button.setStateListAnimator(null);
    button.setPadding(dp(10), dp(2), dp(10), dp(2));
    button.setBackground(touch(Color.TRANSPARENT, 12));
    return button;
  }

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    if (MainActivity.owner == null) {
      startActivity(new Intent(this, MainActivity.class));
      finish();
      return;
    }
    showLong = state != null && state.getBoolean("long");
    requestWindowFeature(Window.FEATURE_NO_TITLE);
    setTitle("快捷清单");
    // Short lists hug their content; a long list scrolls under a fixed header.
    LinearLayout sheet = new LinearLayout(this) {
      @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int screenLimit = Math.round(getResources().getDisplayMetrics().heightPixels * .88f);
        int limit = Math.min(dp(624), screenLimit);
        if (MeasureSpec.getMode(heightSpec) != MeasureSpec.UNSPECIFIED)
          limit = Math.min(limit, MeasureSpec.getSize(heightSpec));
        super.onMeasure(widthSpec, MeasureSpec.makeMeasureSpec(limit, MeasureSpec.AT_MOST));
      }
    };
    sheet.setOrientation(LinearLayout.VERTICAL);
    sheet.setBackground(shape(PAPER, 24));
    sheet.setClipToOutline(true);
    sheet.setPadding(dp(18), dp(16), dp(18), dp(12));

    LinearLayout head = new LinearLayout(this);
    head.setGravity(Gravity.CENTER_VERTICAL);
    avatar = new ImageView(this);
    avatar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    head.addView(avatar, new LinearLayout.LayoutParams(dp(46), dp(46)));
    LinearLayout heading = new LinearLayout(this);
    heading.setOrientation(LinearLayout.VERTICAL);
    heading.setPadding(dp(10), 0, dp(4), 0);
    TextView title = label(21, INK, true);
    title.setText("快捷清单");
    heading.addView(title);
    dayLabel = label(13, MUTED, false);
    heading.addView(dayLabel);
    head.addView(heading, weighted());
    Button close = button("收起");
    close.setOnClickListener(v -> finish());
    head.addView(close);
    sheet.addView(head);

    LinearLayout tabs = new LinearLayout(this);
    tabs.setBackground(shape(TRACK, 15));
    tabs.setPadding(dp(3), dp(3), dp(3), dp(3));
    today = button("今日");
    longList = button("长期 TODO");
    tabs.addView(today, weighted());
    tabs.addView(longList, weighted());
    today.setOnClickListener(v -> switchTab(false));
    longList.setOnClickListener(v -> switchTab(true));
    LinearLayout.LayoutParams tabBox = new LinearLayout.LayoutParams(MATCH, WRAP);
    tabBox.topMargin = dp(14);
    sheet.addView(tabs, tabBox);

    LinearLayout summary = new LinearLayout(this);
    summary.setGravity(Gravity.CENTER_VERTICAL);
    summary.setPadding(dp(3), dp(10), dp(3), dp(6));
    progressLabel = label(13, MUTED, true);
    summary.addView(progressLabel, weighted());
    progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    progress.setProgressTintList(ColorStateList.valueOf(TEAL));
    progress.setProgressBackgroundTintList(ColorStateList.valueOf(MINT));
    progress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    summary.addView(progress, new LinearLayout.LayoutParams(dp(100), dp(7)));
    sheet.addView(summary);

    scroll = new ScrollView(this);
    rows = new LinearLayout(this);
    rows.setOrientation(LinearLayout.VERTICAL);
    GradientDrawable divider = shape(Color.TRANSPARENT, 0);
    divider.setSize(-1, dp(6));
    rows.setDividerDrawable(divider);
    rows.setShowDividers(LinearLayout.SHOW_DIVIDER_MIDDLE);
    scroll.addView(rows);
    sheet.addView(scroll, new LinearLayout.LayoutParams(MATCH, WRAP));

    setContentView(sheet);
    Window window = getWindow();
    window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
    window.setDimAmount(.34f);
    window.setLayout(Math.min(dp(448), getResources().getDisplayMetrics().widthPixels - dp(24)), WRAP);
    setFinishOnTouchOutside(true);
  }

  private void switchTab(boolean toLong) {
    if (showLong == toLong) return;
    showLong = toLong;
    scroll.scrollTo(0, 0);
    draw();
  }
  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    state.putBoolean("long", showLong);
  }
  @Override protected void onResume() {
    super.onResume();
    if (rows == null) return;
    current = this;
    resumed = true;
    draw();
    if (!deferredError.isEmpty()) {
      Toast.makeText(this, deferredError, Toast.LENGTH_SHORT).show();
      deferredError = "";
    }
    if (MainActivity.owner != null) MainActivity.owner.evaluate("window.androidPanelRefresh?.()");
  }
  @Override protected void onPause() {
    // A pending response may arrive after pressing Home. Keep receiving it until
    // destruction; only display the new snapshot when the sheet is visible.
    resumed = false;
    super.onPause();
  }
  @Override protected void onDestroy() {
    if (current == this) current = null;
    super.onDestroy();
  }
  void result(String error) {
    waiting = false;
    if (!error.isEmpty()) {
      if (resumed) Toast.makeText(this, error, Toast.LENGTH_SHORT).show();
      else deferredError = error;
    }
    draw();
  }
  private void paintTab(Button button, boolean selected) {
    button.setSelected(selected);
    button.setTextColor(selected ? Color.WHITE : MUTED);
    button.setBackground(touch(selected ? TEAL : Color.TRANSPARENT, 12));
  }
  void draw() {
    if (!resumed) return;
    JSONObject data = PanelService.snapshot;
    paintTab(today, !showLong);
    paintTab(longList, showLong);
    String day = data.optString("day");
    try { dayLabel.setText(LocalDate.parse(day).format(DATE)); }
    catch (DateTimeParseException ignored) { dayLabel.setText(LocalDate.now().format(DATE)); }
    int id = PanelService.personaIcon(this, data);
    if (id != iconId) { avatar.setImageResource(id); iconId = id; }
    JSONArray list = data.optJSONArray(showLong ? "long" : "today");
    int total = list == null ? 0 : list.length(), done = PanelService.completed(list);
    progressLabel.setText(data.optBoolean("busy") ? "正在编辑或同步，暂时只读" : "已完成 " + done + " / " + total);
    ((View) progressLabel.getParent()).setVisibility(total == 0 ? View.GONE : View.VISIBLE);
    progress.setMax(Math.max(1, total));
    progress.setProgress(done);
    rows.removeAllViews();
    if (total == 0) {
      TextView empty = label(15, MUTED, false);
      empty.setText(list == null ? "正在读取清单…" : showLong ? "暂无长期 TODO" : "今天没有安排");
      empty.setGravity(Gravity.CENTER);
      empty.setPadding(0, dp(22), 0, dp(18));
      rows.addView(empty);
      return;
    }
    for (int i = 0; i < total; i++) {
      JSONObject item = list.optJSONObject(i);
      if (item != null) rows.addView(itemRow(item, day, data.optBoolean("busy")));
    }
  }

  private static void style(SpannableStringBuilder text, Object span, int start, int end) {
    text.setSpan(span, start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
  }
  private CheckBox itemRow(JSONObject item, String day, boolean busy) {
    boolean done = item.optBoolean("done"), conflict = item.optBoolean("conflict");
    String start = item.optString("start"), due = item.optString("ddl");
    String detail = showLong ? (due.isEmpty() ? "无截止日期" : "截止 " + due)
      : (start.isEmpty() ? "当日 TODO" : start + " – " + item.optString("end"));
    int metaColor = !showLong && !start.isEmpty() ? TEAL : MUTED;
    if (showLong && !done && !due.isEmpty() && !day.isEmpty() && due.compareTo(day) <= 0) {
      boolean overdue = due.compareTo(day) < 0;
      detail += overdue ? " · 已逾期" : " · 今天截止";
      metaColor = overdue ? CORAL : AMBER;
    }
    SpannableStringBuilder text = new SpannableStringBuilder(item.optString("title"));
    if (done) style(text, new StrikethroughSpan(), 0, text.length());
    text.append('\n');
    int meta = text.length();
    text.append(detail);
    style(text, new ForegroundColorSpan(done ? MUTED : metaColor), meta, text.length());
    if (item.optBoolean("important") || conflict) {
      int flag = text.length();
      if (item.optBoolean("important")) text.append(" · 重要");
      if (conflict) text.append(" · 版本冲突");
      style(text, new ForegroundColorSpan(done ? MUTED : CORAL), flag, text.length());
    }
    style(text, new RelativeSizeSpan(.82f), meta, text.length());
    style(text, new TypefaceSpan("sans-serif"), meta, text.length());

    CheckBox box = new CheckBox(this);
    box.setText(text);
    box.setTextSize(16);
    box.setTextColor(done ? MUTED : INK);
    box.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
    box.setButtonTintList(new ColorStateList(new int[][]{
      {-android.R.attr.state_enabled}, {android.R.attr.state_checked}, {}},
      new int[]{0xff95a49a, TEAL, MUTED}));
    box.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
    box.setMinHeight(dp(60));
    box.setPadding(dp(6), dp(9), dp(6), dp(9));
    box.setChecked(done);
    // Use the same four states as the day list, with lighter fills on the sheet.
    int tone;
    switch (item.optString("color")) {
      case "done": tone = 0xffdff3e6; break;
      case "important": tone = 0xffffe4dc; break;
      case "past": tone = 0xffe9eeef; break;
      default: tone = 0xfffff3d4;
    }
    box.setBackground(touch(tone, 13));
    box.setEnabled(!waiting && !busy && !conflict);
    box.setOnClickListener(v -> toggle(item, box.isChecked()));
    return box;
  }

  private void toggle(JSONObject item, boolean done) {
    MainActivity owner = MainActivity.owner;
    if (owner == null) { finish(); return; }
    if (waiting || PanelService.snapshot.optBoolean("busy") || item.optBoolean("conflict")) { draw(); return; }
    JSONObject command = new JSONObject();
    try {
      command.put("type", "toggle").put("id", item.getString("id"))
        .put("revision", item.getString("revision")).put("done", done);
    } catch (JSONException e) { draw(); return; }
    waiting = true;
    draw();
    owner.evaluate("window.androidPanelToggle(" + command.toString() + ")");
  }
}
