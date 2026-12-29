package app.las78.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.DisplayMetrics;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** The alliance's own dashboard charts, one at a time, as the site makes them small for a phone
 * (api/_phone_charts.js): rows with a bar, lines, or the start of a table. */
final class Charts {
  private Charts() {}

  /** `h`: what there is above the tabs. */
  static Widgets.Page draw(Context context, Theme t, int id, JSONArray charts, int w, int h) {
    int n = charts == null ? 0 : charts.length();
    if (n == 0)
      return Officers.message(
          context, t, "Charts",
          charts == null
              ? "Waiting for the site." : "Your alliance's dashboard has no charts yet.");
    Widgets.Page p = new Widgets.Page(context, R.layout.chart);
    RemoteViews v = p.v;
    Widgets.open(context, v, android.R.id.background, "dashboard.html");
    v.removeAllViews(R.id.rows);
    v.setViewVisibility(R.id.arrows, n > 1 ? View.VISIBLE : View.GONE);
    int at = Math.floorMod(TabbedWidget.get(context, TabbedWidget.CHART, id), n);
    arrow(context, v, t, id, R.id.before, R.id.before_line, R.id.before_sign, "‹", (at + n - 1) % n);
    arrow(context, v, t, id, R.id.after, R.id.after_line, R.id.after_sign, "›", (at + 1) % n);
    v.setContentDescription(R.id.before, "Chart before");
    v.setContentDescription(R.id.after, "Next chart");
    Widgets.text(v, R.id.which, (at + 1) + " of " + n, t.muted);
    JSONObject chart = charts.optJSONObject(at);
    String type = chart.optString("type"), sub = chart.optString("sub");
    Widgets.text(v, R.id.title, chart.optString("title"), t.heading);
    int room = h - 60; // under the title
    if (type.equals("line")) {
      Widgets.text(v, R.id.sub, names(chart, t, sub), t.muted);
      RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.chart_picture);
      r.setImageViewBitmap(R.id.picture, lines(context, t, chart, w - 32, room));
      r.setContentDescription(R.id.picture, chart.optString("title"));
      v.addView(R.id.rows, r);
      return p;
    }
    JSONArray rows = chart.optJSONArray("rows");
    boolean table = type.equals("table");
    int fit = Math.max(1, room / (table ? 22 : 24) - (table ? 1 : 0));
    int shown = Math.min(fit, rows == null ? 0 : rows.length()), of = chart.optInt("of", shown);
    if (shown < of)
      sub = (sub.isEmpty() || w < Widgets.ROOMY ? "First " : sub + " · first ") + shown + " of " + of;
    Widgets.text(v, R.id.sub, sub, t.muted);
    if (table) {
      JSONArray columns = chart.optJSONArray("columns");
      int across = Math.max(2, Math.min(columns.length(), (w - 32) / 78));
      v.addView(R.id.rows, cells(context, t, columns, across, t.accent, false));
      for (int i = 0; i < shown; i++)
        v.addView(R.id.rows, cells(context, t, rows.optJSONArray(i), across, t.text, true));
      return p;
    }
    for (int i = 0; i < shown; i++) {
      JSONArray a = rows.optJSONArray(i);
      RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.chart_bar);
      Widgets.line(r, R.id.row_line, t);
      Widgets.text(r, R.id.row_name, a.optString(0), t.text);
      r.setImageViewBitmap(R.id.bar, Standings.bar((float) a.optDouble(1, 0), t.accent, t));
      Widgets.text(r, R.id.row_when, a.optString(2), t.text);
      v.addView(R.id.rows, r);
    }
    return p;
  }

  private static void arrow(
      Context context, RemoteViews v, Theme t, int id, int view, int line, int sign, String words,
      int chart) {
    v.setInt(line, "setColorFilter", t.border);
    Widgets.text(v, sign, words, t.accent);
    if (id != 0)
      v.setOnClickPendingIntent(
          view, TabbedWidget.tap(context, OfficersWidget.class, id, TabbedWidget.CHART, chart));
  }

  private static RemoteViews cells(
      Context context, Theme t, JSONArray words, int across, int color, boolean line) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.chart_cells);
    if (line) Widgets.line(r, R.id.row_line, t);
    for (int i = 0; i < across; i++) {
      RemoteViews c = new RemoteViews(context.getPackageName(), R.layout.chart_cell);
      Widgets.text(c, R.id.cell, words.optString(i), i == 0 || !line ? color : t.muted);
      r.addView(R.id.cells, c);
    }
    return r;
  }

  private static int color(int i, Theme t) {
    return i == 0 ? t.accent : new int[] {0xFFFBBF24, 0xFF4ADE80, 0xFFF472B6}[(i - 1) % 3];
  }

  /** What each line is, in its colour. */
  private static CharSequence names(JSONObject chart, Theme t, String tab) {
    JSONArray lines = chart.optJSONArray("lines");
    SpannableStringBuilder out = new SpannableStringBuilder();
    for (int i = 0; i < lines.length(); i++) {
      if (i > 0) out.append("  ");
      int from = out.length();
      out.append(lines.optJSONObject(i).optString("name"));
      if (lines.length() > 1)
        out.setSpan(
            new ForegroundColorSpan(color(i, t)), from, out.length(),
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
    if (chart.optInt("of") > lines.length()) out.append("  of " + chart.optInt("of"));
    return tab.isEmpty() ? out : out.append(" · ").append(tab);
  }

  /** "9.1M" (api/_phone_charts.js short). */
  private static String brief(double n) {
    double a = Math.abs(n);
    if (a >= 1e9) return trim(n / 1e9) + "B";
    if (a >= 1e6) return trim(n / 1e6) + "M";
    return a >= 1e4 ? trim(n / 1e3) + "K" : trim(n);
  }

  private static String trim(double n) {
    return String.format(Locale.ROOT, "%.1f", n).replaceAll("\\.0$", "");
  }

  private static Bitmap lines(Context context, Theme t, JSONObject chart, int wDp, int hDp) {
    DisplayMetrics m = context.getResources().getDisplayMetrics();
    // (larger text on the phone has already made these sizes smaller, so the picture is drawn larger)
    float d = m.density, text = 12 * d;
    int w = Math.round(wDp * d), h = Math.max(1, Math.round(hDp * d));
    Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
    Canvas canvas = new Canvas(out);
    JSONArray labels = chart.optJSONArray("labels"), lines = chart.optJSONArray("lines");
    double lo = Double.MAX_VALUE, hi = -Double.MAX_VALUE;
    for (int i = 0; i < lines.length(); i++) {
      JSONArray v = lines.optJSONObject(i).optJSONArray("values");
      for (int j = 0; j < v.length(); j++) {
        if (v.isNull(j)) continue;
        lo = Math.min(lo, v.optDouble(j));
        hi = Math.max(hi, v.optDouble(j));
      }
    }
    // Its own range, not from nought, so that growth shows (as on the dashboard)
    boolean above = lo >= 0;
    double pad = hi > lo ? (hi - lo) * .1 : Math.max(1, Math.abs(hi) * .1);
    lo = above ? Math.max(0, lo - pad) : lo - pad;
    hi += pad;

    Paint words = new Paint(Paint.ANTI_ALIAS_FLAG);
    words.setTextSize(text);
    words.setColor(t.muted);
    Paint grid = new Paint();
    grid.setColor(Backdrop.alpha(t.border, .45f));
    grid.setStrokeWidth(Math.max(1, d));
    float left = Math.max(words.measureText(brief(lo)), words.measureText(brief(hi))) + 8 * d;
    left = Math.max(left, words.measureText(brief((lo + hi) / 2)) + 8 * d);
    float right = w - 8 * d, top = lines.length() == 1 ? text * 1.9f : text, bottom = h - text * 1.8f;
    for (int i = 0; i < 3; i++) {
      float y = top + (bottom - top) * i / 2;
      canvas.drawLine(left, y, w, y, grid);
      canvas.drawText(brief(hi - (hi - lo) * i / 2), 0, y + text * .35f, words);
    }

    int n = labels.length();
    float step = (right - left - 8 * d) / (n - 1), from = left + 8 * d;
    // As many of the names along the bottom as there is room for, the last among them
    float widest = 0;
    for (int i = 0; i < n; i++) widest = Math.max(widest, words.measureText(cut(labels, i)));
    int every = Math.max(1, (int) Math.ceil((widest + 8 * d) / step));
    for (int i = n - 1; i >= 0; i -= every) {
      String s = cut(labels, i);
      float wide = words.measureText(s);
      float x = Math.min(w - wide, Math.max(0, from + step * i - wide / 2));
      canvas.drawText(s, x, h - text * .3f, words);
    }

    Paint line = new Paint(Paint.ANTI_ALIAS_FLAG), dot = new Paint(Paint.ANTI_ALIAS_FLAG);
    line.setStyle(Paint.Style.STROKE);
    line.setStrokeWidth(2.2f * d);
    line.setStrokeJoin(Paint.Join.ROUND);
    for (int i = lines.length() - 1; i >= 0; i--) {
      JSONArray v = lines.optJSONObject(i).optJSONArray("values");
      line.setColor(color(i, t));
      dot.setColor(color(i, t));
      Path path = new Path();
      boolean first = true;
      for (int j = 0; j < v.length(); j++) {
        if (v.isNull(j)) continue; // a gap is joined up, as on the dashboard
        float x = from + step * j;
        float y = (float) (bottom - (v.optDouble(j) - lo) / (hi - lo) * (bottom - top));
        if (first) path.moveTo(x, y);
        else path.lineTo(x, y);
        first = false;
        if (n <= 20) canvas.drawCircle(x, y, 3 * d, dot);
      }
      canvas.drawPath(path, line);
    }
    // One line: its latest number
    JSONArray v = lines.optJSONObject(0).optJSONArray("values");
    if (lines.length() == 1 && !v.isNull(n - 1)) {
      String s = brief(v.optDouble(n - 1));
      words.setColor(t.text);
      words.setFakeBoldText(true);
      float y = (float) (bottom - (v.optDouble(n - 1) - lo) / (hi - lo) * (bottom - top));
      canvas.drawText(s, w - words.measureText(s), y - 7 * d, words);
    }
    return out;
  }

  private static String cut(JSONArray labels, int i) {
    String s = labels.optString(i);
    return s.length() > 9 ? s.substring(0, 8) + "…" : s;
  }
}
