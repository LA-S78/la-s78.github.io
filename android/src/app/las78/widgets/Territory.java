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
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/**
 * The territory map: each territory in its alliance's colour, an academy's in its parent's. Made
 * small, only the person's own alliance is lit. The outlines are the site's own drawings
 * (tools/generate.mjs), of the season our server is in.
 */
final class Territory {
  private final Alliances alliances;
  private final JSONObject owners;
  private final boolean second;
  /** Territories held, by alliance, its academies' included. */
  private final Map<String, Integer> held = new HashMap<String, Integer>();
  private final List<String> order;

  private Territory(JSONObject data) {
    alliances = new Alliances(data.optJSONObject("alliances"));
    JSONObject season = data.optJSONObject("season");
    second = season != null && season.optInt("ours") == 2;
    JSONObject o = data.optJSONObject(second ? "season2_ownership" : "territory_ownership");
    owners = o == null ? new JSONObject() : o;
    for (java.util.Iterator<String> i = owners.keys(); i.hasNext(); ) {
      String family = owner(i.next());
      if (family == null) continue;
      Integer n = held.get(family);
      held.put(family, n == null ? 1 : n + 1);
    }
    order = new ArrayList<String>(held.keySet());
    Collections.sort(
        order,
        new Comparator<String>() {
          @Override
          public int compare(String a, String b) {
            int more = held.get(b) - held.get(a);
            return more != 0 ? more : alliances.rank(a) - alliances.rank(b);
          }
        });
  }

  /** Whose territory it is, or null. */
  private String owner(String id) {
    JSONObject o = owners.optJSONObject(id);
    return o == null ? null : alliances.family(o.optString("owner"));
  }

  static Widgets.Page draw(Context context, Theme t, long now, int w, int h) {
    boolean small = w < Widgets.WIDE, beside = !small && h < 215;
    Widgets.Page p =
        new Widgets.Page(
            context,
            small
                ? R.layout.territory_small
                : beside ? R.layout.territory_wide : R.layout.territory);
    RemoteViews v = p.v;
    Widgets.open(context, v, android.R.id.background, "alliance.html#nap-territory");
    JSONObject data = Store.more(context, Store.MAP);
    if (data == null) {
      Widgets.text(v, R.id.title, "Territory map", small ? t.accent : t.heading);
      Widgets.text(v, R.id.legend, "Waiting for the map", t.muted);
      if (!small) Widgets.text(v, R.id.when, "", t.muted);
      v.setImageViewBitmap(R.id.map, null);
      return p;
    }
    Territory map = new Territory(data);
    String mine = map.alliances.family(new SignIn(context).alliance());
    // In a tall, narrow one there is room for a list too
    int lines = small ? Math.min(6, (h - 170) / 17) : 0;
    boolean only = small && mine != null && lines < 1;
    Widgets.text(
        v, R.id.title,
        !small ? beside || w < 290 ? "Territory" : "Territory map" : only ? "[" + mine + "] Territory" : "Territory",
        small ? t.accent : t.heading);
    // Theirs is in the list, however few it holds
    int n = held(map, mine), most = small ? Math.max(1, lines) : beside
        ? Math.max(2, Math.min(6, (h - 75) / 18)) : Math.max(3, Math.min(6, (w - 20) / 66));
    if (n > 0 && map.order.indexOf(mine) >= most) {
      map.order.remove(mine);
      map.order.add(most - 1, mine);
    }
    CharSequence legend =
        only
            ? n + " held"
            : map.legend(most, small || beside ? "\n" : "    ", t);
    Widgets.text(v, R.id.legend, legend, only ? t.muted : t.text);
    long at = Store.moreAt(context, Store.MAP);
    if (!small)
      Widgets.text(
          v, R.id.when, at == 0 || (beside && h < 135) ? "" : "Updated " + Widgets.clock(context, at, now), t.muted);
    v.setImageViewBitmap(R.id.map, map.picture(context, t, only ? mine : null, w, h));
    v.setContentDescription(R.id.map, "Territory map");
    return p;
  }

  private static int held(Territory map, String tag) {
    Integer n = tag == null ? null : map.held.get(tag);
    return n == null ? 0 : n;
  }

  /** The alliances holding most, with their colours. */
  private CharSequence legend(int most, String between, Theme t) {
    SpannableStringBuilder out = new SpannableStringBuilder();
    for (int i = 0; i < Math.min(most, order.size()); i++) {
      if (i > 0) out.append(between);
      int from = out.length();
      out.append("●");
      out.setSpan(
          new ForegroundColorSpan(shown(order.get(i), t)), from, from + 1,
          Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
      out.append(" ").append(order.get(i)).append(" " + held.get(order.get(i)));
    }
    return out.length() == 0 ? "None held yet" : out;
  }

  private int shown(String tag, Theme t) {
    int c = alliances.color(tag);
    return c == 0 ? t.muted : c;
  }

  /** `only`: the one alliance to light, or null for all. */
  private Bitmap picture(Context context, Theme t, String only, int w, int h) {
    try (BufferedReader in =
        new BufferedReader(
            new InputStreamReader(
                context.getResources().openRawResource(second ? R.raw.map2 : R.raw.map1),
                StandardCharsets.UTF_8))) {
      String[] size = in.readLine().split(" ");
      float across = Float.parseFloat(size[0]), down = Float.parseFloat(size[1]);
      float d = context.getResources().getDisplayMetrics().density;
      // As large as it is shown, but Android refuses widgets whose pictures are too large
      float scale = Math.min(w * d / across, h * d / down);
      scale = Math.min(scale, (float) Math.sqrt(700000 / (across * down)));
      Bitmap out =
          Bitmap.createBitmap(
              Math.max(1, Math.round(across * scale)), Math.max(1, Math.round(down * scale)),
              Bitmap.Config.ARGB_8888);
      Canvas canvas = new Canvas(out);
      canvas.scale(scale, scale);
      Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), edge = new Paint(Paint.ANTI_ALIAS_FLAG);
      edge.setStyle(Paint.Style.STROKE);
      edge.setStrokeJoin(Paint.Join.ROUND);
      edge.setStrokeWidth(d / scale);
      edge.setColor(t.dark);
      int empty = mix(t.dark, t.text, only == null ? .2f : .13f);
      for (String line; (line = in.readLine()) != null; ) {
        int space = line.indexOf(' ');
        String family = owner(line.substring(0, space));
        Path shape = shape(line.substring(space + 1));
        fill.setColor(
            family == null || (only != null && !only.equals(family)) ? empty : shown(family, t));
        canvas.drawPath(shape, fill);
        canvas.drawPath(shape, edge);
      }
      return out;
    } catch (IOException e) {
      throw new IllegalStateException(e); // it's in the app
    }
  }

  private static Path shape(String words) {
    Path p = new Path();
    for (String part : words.split(";")) {
      boolean first = true;
      for (String corner : part.split(" ")) {
        int comma = corner.indexOf(',');
        float x = Integer.parseInt(corner.substring(0, comma));
        float y = Integer.parseInt(corner.substring(comma + 1));
        if (first) p.moveTo(x, y);
        else p.lineTo(x, y);
        first = false;
      }
      p.close();
    }
    return p;
  }

  private static int mix(int a, int b, float part) {
    return Color.rgb(
        Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * part),
        Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * part),
        Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * part));
  }
}
