package app.las78.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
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
    String type = chart.optString("type");
    String sub = chart.optString(chart.has("note") ? "note" : "sub");
    Widgets.text(v, R.id.title, chart.optString("title"), t.heading);
    JSONArray keys = chart.optJSONArray(type.equals("line") ? "lines" : "keys");
    int across = legend(context, v, t, keys, chart, w - 32, h);
    int room = h - 60 - across * 15; // under the title and the legend
    if (type.equals("line")) {
      Widgets.text(v, R.id.sub, keys.length() == 1 ? names(keys, sub) : sub, t.muted);
      RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.chart_picture);
      r.setImageViewBitmap(R.id.picture, lines(context, t, chart, w - 32, room));
      r.setContentDescription(R.id.picture, chart.optString("title"));
      v.addView(R.id.rows, r);
      return p;
    }
    JSONArray rows = chart.optJSONArray("rows");
    boolean table = type.equals("table");
    String stack = chart.optString("stack");
    int fit = Math.max(1, room / (table ? 22 : stack.isEmpty() ? 24 : 26) - (table ? 1 : 0));
    int shown = Math.min(fit, rows == null ? 0 : rows.length()), of = chart.optInt("of", shown);
    if (shown < of)
      sub = (sub.isEmpty() || w < Widgets.ROOMY ? "First " : sub + " · first ") + shown + " of " + of;
    Widgets.text(v, R.id.sub, sub, t.muted);
    if (table) {
      JSONArray columns = chart.optJSONArray("columns");
      int fields = Math.max(2, Math.min(columns.length(), (w - 32) / 78));
      v.addView(R.id.rows, cells(context, t, columns, fields, t.accent, false));
      String hits = "" + chart.optJSONArray("hits"); // the rows the chart marks: "[0,3]"
      for (int i = 0; i < shown; i++) {
        RemoteViews row = cells(context, t, rows.optJSONArray(i), fields, t.text, true);
        if (hits.matches(".*\\b" + i + "\\b.*"))
          row.setInt(R.id.cells, "setBackgroundColor", Backdrop.alpha(t.accent, .2f));
        v.addView(R.id.rows, row);
      }
      return p;
    }
    for (int i = 0; i < shown; i++) {
      JSONArray a = rows.optJSONArray(i);
      RemoteViews r =
          new RemoteViews(
              context.getPackageName(),
              stack.isEmpty() ? R.layout.chart_bar : R.layout.chart_bar_parts);
      Widgets.line(r, R.id.row_line, t);
      Widgets.text(r, R.id.row_name, a.optString(0), t.text);
      r.setImageViewBitmap(R.id.bar, bar(t, a, stack));
      Widgets.text(r, R.id.row_when, a.optString(2), t.text);
      // Every bar is full, so there is no number for it (as on the dashboard)
      if (stack.equals("percent")) r.setViewVisibility(R.id.row_when, View.GONE);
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

  /** Which colour (api/_phone_charts.js colour()) in this theme, as the dashboard's CSS has them
   * (_css/portal/70-alliance-dashboard.css .dw-s0…, .dw-d0…). */
  static int color(Theme t, String which) {
    final int gold = 0xFFB8975A, danger = 0xFFFCA5A5, white = 0xFFFFFFFF;
    try {
      if (which.startsWith("#")) return Color.parseColor(which);
      if (which.startsWith("r")) {
        float at = Math.max(0, Math.min(1, Float.parseFloat(which.substring(1)))) * 2;
        final int red = 0xFFC45048, yellow = 0xFFD6A83A, green = 0xFF60AA56;
        int c = at < 1 ? mix(yellow, red, at) : mix(green, yellow, at - 1);
        return mix(c, t.accent, .85f);
      }
      int i = which.charAt(1) - '0';
      if (which.startsWith("d"))
        return mix(
            new int[] {0xFF3987E5, 0xFFD95926, 0xFF199E70, 0xFFC98500, 0xFFD55181, 0xFF0CA30C}[i],
            t.accent, .82f);
      // Sanctuary's accent is itself orange-gold
      boolean own = t.id.equals("sanctuary");
      if (i == 1) return own ? 0xFF6FA8DC : gold;
      if (i == 2) return mix(t.accent, white, .55f);
      if (i == 3) return mix(gold, danger, .55f);
      if (i == 4) return own ? 0xFF8FBF7F : mix(t.accent, gold, .45f);
      if (i == 5) return t.muted;
    } catch (RuntimeException e) {
      // one this version doesn't know
    }
    return t.accent;
  }

  /** CSS color-mix(in srgb, a part, b). */
  private static int mix(int a, int b, float part) {
    return Color.rgb(
        Math.round(Color.red(a) * part + Color.red(b) * (1 - part)),
        Math.round(Color.green(a) * part + Color.green(b) * (1 - part)),
        Math.round(Color.blue(a) * part + Color.blue(b) * (1 - part)));
  }

  /** What each colour stands for, under the title. Returns the lines it takes: none for one. */
  private static int legend(
      Context context, RemoteViews v, Theme t, JSONArray keys, JSONObject chart, int w, int h) {
    int n = keys == null ? 0 : keys.length();
    v.setViewVisibility(R.id.legend, n > 1 ? View.VISIBLE : View.GONE);
    if (n < 2) return 0;
    SpannableStringBuilder out = new SpannableStringBuilder();
    for (int i = 0; i < n; i++) {
      JSONArray key = keys.optJSONArray(i);
      JSONObject line = keys.optJSONObject(i);
      if (i > 0) out.append("   ");
      int from = out.length();
      out.append("■");
      out.setSpan(
          new ForegroundColorSpan(
              color(t, key != null ? key.optString(1) : line.optString("color", "s" + i))),
          from, from + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
      // (a name stays on one line, beside its colour)
      String name = key != null ? key.optString(0) : line.optString("name");
      out.append("\u00a0").append(cut(name, 18).replace(' ', '\u00a0'));
    }
    if (chart.has("lines") && chart.optInt("of") > n)
      out.append("   +" + (chart.optInt("of") - n));
    Widgets.text(v, R.id.legend, out, t.text);
    Paint p = new Paint();
    p.setTextSize(12);
    int most = h < 130 ? 1 : h < 260 ? 2 : 3;
    int lines = (int) Math.min(most, Math.ceil(p.measureText(out.toString()) * 1.08f / w));
    v.setInt(R.id.legend, "setMaxLines", lines);
    return lines;
  }

  private static String names(JSONArray lines, String tab) {
    String name = lines.optJSONObject(0).optString("name");
    return tab.isEmpty() ? name : name + " · " + tab;
  }

  /** A row's bar: one, its parts end to end, or (`stack` "group") one under the other. */
  private static Bitmap bar(Theme t, JSONArray row, String stack) {
    JSONArray parts = row.optJSONArray(3);
    if (parts == null) return Standings.bar((float) row.optDouble(1, 0), t.accent, t);
    if (stack.isEmpty()) {
      JSONArray one = parts.optJSONArray(0);
      return Standings.bar((float) one.optDouble(0, 0), color(t, one.optString(1)), t);
    }
    int w = 480, h = 42, n = parts.length();
    Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
    Canvas canvas = new Canvas(out);
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    boolean group = stack.equals("group");
    Path shape = new Path();
    shape.addRoundRect(0, 0, w, h, 9, 9, Path.Direction.CW);
    canvas.clipPath(shape);
    canvas.drawColor(Backdrop.alpha(t.dark, .8f));
    float x = 0, each = (h + 3f) / n;
    for (int i = 0; i < n; i++) {
      JSONArray one = parts.optJSONArray(i);
      float wide = w * (float) one.optDouble(0, 0);
      p.setColor(color(t, one.optString(1)));
      if (wide <= 0) continue;
      if (group) canvas.drawRect(0, each * i, Math.max(3, wide), each * (i + 1) - 3, p);
      else {
        canvas.drawRect(x, 0, x + wide, h, p);
        p.setColor(t.dark); // a line between two
        canvas.drawRect(x + wide - 2, 0, x + wide, h, p);
        x += wide;
      }
    }
    return out;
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
      int color = color(t, lines.optJSONObject(i).optString("color", "s" + i));
      line.setColor(color);
      dot.setColor(color);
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
    return cut(labels.optString(i), 9);
  }

  private static String cut(String s, int most) {
    return s.length() > most ? s.substring(0, most - 1) + "…" : s;
  }
}
