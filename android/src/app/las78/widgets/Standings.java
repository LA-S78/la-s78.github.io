package app.las78.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The NAP alliances' might and its change over 7 days, as the site's Stats tab has them
 * (js/stats.js). Made small, only the person's own alliance.
 */
final class Standings {
  private static final int UP = 0xFF4ADE80, DOWN = 0xFFF87171;

  private static final class Row {
    String tag;
    int rank, color;
    double now, change = Double.NaN;
  }

  private Standings() {}

  static Widgets.Page draw(Context context, Theme t, int w, int h) {
    JSONObject data = Store.more(context, Store.STATS);
    List<Row> rows = data == null ? new ArrayList<Row>() : rows(data);
    boolean narrow = w < Widgets.WIDE;
    if (narrow && h < 230) {
      String mine = new SignIn(context).alliance();
      for (Row r : rows) if (r.tag.equals(mine)) return one(context, t, r, h);
    }
    Widgets.Page p = new Widgets.Page(context, R.layout.standings);
    RemoteViews v = p.v;
    page(context, v);
    Widgets.text(v, R.id.title, w < 290 ? "Standings" : "NAP standings", t.heading);
    Widgets.text(v, R.id.when, narrow ? "" : "Might, 7 days", t.muted);
    v.removeAllViews(R.id.rows);
    if (rows.isEmpty()) {
      RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.note);
      Widgets.text(
          r, R.id.note, data == null ? "Waiting for the standings" : "No numbers yet", t.muted);
      v.addView(R.id.rows, r);
      return p;
    }
    double most = 1;
    for (Row r : rows) most = Math.max(most, r.now);
    int room = Math.max(1, (h - 52) / 25);
    for (int i = 0; i < Math.min(room, rows.size()); i++) {
      Row a = rows.get(i);
      RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.standings_row);
      Widgets.line(r, R.id.row_line, t);
      Widgets.text(r, R.id.rank, "" + a.rank, t.muted);
      Widgets.text(r, R.id.tag, "[" + a.tag + "]", color(a, t));
      Widgets.text(r, R.id.might, might(a.now), t.text);
      r.setImageViewBitmap(
          R.id.bar, w < 280 ? null : bar((float) (a.now / most), a.color == 0 ? t.accent : a.color, t));
      change(r, a, t);
      r.setViewVisibility(R.id.change, narrow ? View.GONE : View.VISIBLE);
      v.addView(R.id.rows, r);
    }
    return p;
  }

  private static Widgets.Page one(Context context, Theme t, Row a, int h) {
    Widgets.Page p = new Widgets.Page(context, R.layout.standings_small);
    RemoteViews v = p.v;
    page(context, v);
    Widgets.text(v, R.id.title, "[" + a.tag + "] Standing", t.accent);
    Widgets.text(v, R.id.big, "#" + a.rank, color(a, t));
    Widgets.text(v, R.id.might, might(a.now) + " might", t.muted);
    Widgets.line(v, R.id.line, t);
    change(v, a, t);
    boolean known = !Double.isNaN(a.change) && h >= 135;
    v.setViewVisibility(R.id.change, known ? View.VISIBLE : View.GONE);
    Widgets.text(v, R.id.when, known ? "in 7 days" : "", t.muted);
    v.setViewVisibility(R.id.line, known ? View.VISIBLE : View.GONE);
    return p;
  }

  private static void page(Context context, RemoteViews v) {
    Widgets.open(context, v, android.R.id.background, "alliance.html#nap-stats");
  }

  private static int color(Row a, Theme t) {
    return a.color == 0 ? t.text : Backdrop.readable(a.color);
  }

  private static void change(RemoteViews v, Row a, Theme t) {
    boolean known = !Double.isNaN(a.change);
    Widgets.text(
        v, R.id.change,
        !known ? "–" : (a.change < 0 ? "−" : "+") + might(Math.abs(a.change)),
        !known ? t.muted : a.change < 0 ? DOWN : UP);
  }

  /** "12.29B", "269M". */
  static String might(double n) {
    if (n >= 1e9) return String.format(Locale.ROOT, "%.2fB", n / 1e9);
    if (n >= 1e6) return Math.round(n / 1e6) + "M";
    if (n >= 1e3) return Math.round(n / 1e3) + "K";
    return "" + Math.round(n);
  }

  /** In the NAP's own order, for alliances with a number on the last day. */
  private static List<Row> rows(JSONObject data) {
    List<Row> out = new ArrayList<Row>();
    List<String> days = new ArrayList<String>();
    JSONArray d = data.optJSONArray("days");
    for (int i = 0; d != null && i < d.length(); i++) days.add(d.optString(i));
    JSONArray nap = data.optJSONArray("nap");
    JSONObject all = data.optJSONObject("alliances");
    if (days.isEmpty() || nap == null || all == null) return out;
    int last = days.size() - 1;
    String week =
        LocalDate.parse(days.get(last)).minusDays(7).format(DateTimeFormatter.ISO_LOCAL_DATE);
    int before = -1;
    for (int i = 0; i <= last; i++) if (days.get(i).compareTo(week) <= 0) before = i;
    for (int i = 0; i < nap.length(); i++) {
      JSONObject a = nap.optJSONObject(i);
      JSONObject might = a == null ? null : all.optJSONObject(a.optString("tag"));
      if (might == null) continue;
      Row r = new Row();
      r.tag = a.optString("tag");
      r.rank = a.optInt("rank", i + 1);
      r.color = CalendarData.color(a.optString("color"));
      r.now = might.optDouble(days.get(last));
      if (Double.isNaN(r.now)) continue;
      // A day can be missing: the nearest before it, up to three
      for (int j = before; j >= 0 && j >= before - 3 && Double.isNaN(r.change); j--)
        r.change = r.now - might.optDouble(days.get(j));
      out.add(r);
    }
    return out;
  }

  /** A bar filled to `part` of its length. */
  static Bitmap bar(float part, int color, Theme t) {
    int w = 240, h = 12;
    Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
    Canvas canvas = new Canvas(out);
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    p.setColor(Backdrop.alpha(t.dark, .8f));
    canvas.drawRoundRect(0, 0, w, h, h / 2f, h / 2f, p);
    p.setColor(color);
    if (part > 0) canvas.drawRoundRect(0, 0, Math.max(h, w * part), h, h / 2f, h / 2f, p);
    return out;
  }
}
