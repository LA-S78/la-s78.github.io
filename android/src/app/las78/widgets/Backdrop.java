package app.las78.widgets;

import android.content.Context;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Build;

/** The pictures behind the widgets: the theme's gradient, an event's scene and the trim. */
final class Backdrop {
  private Backdrop() {}

  static int alpha(int color, float a) {
    return Color.argb(
        Math.round(255 * a), Color.red(color), Color.green(color), Color.blue(color));
  }

  /** An alliance's colour, lightened until it reads on a dark card (as the site's .ally-text). */
  static int readable(int color) {
    float[] rgb = {Color.red(color), Color.green(color), Color.blue(color)};
    int c = color;
    for (int i = 0; i < 12 && Color.luminance(c) < 0.32f; i++) {
      for (int j = 0; j < 3; j++) rgb[j] += (255 - rgb[j]) * 0.12f;
      c = Color.rgb(Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2]));
    }
    return c;
  }

  /** The corner the phone gives widgets (Android 12 on), or our own. */
  static float corner(Context context) {
    Resources r = context.getResources();
    if (Build.VERSION.SDK_INT >= 31)
      return r.getDimension(android.R.dimen.system_app_widget_background_radius);
    return 22 * r.getDisplayMetrics().density;
  }

  /** `scene`: 0 for none; `at`: which part of it, 0 left to 1 right. Sizes in dp. */
  static Bitmap backdrop(
      Context context, Theme theme, int widthDp, int heightDp, int scene, float strength,
      float at) {
    float d = context.getResources().getDisplayMetrics().density;
    int w = Math.max(1, Math.round(widthDp * d)), h = Math.max(1, Math.round(heightDp * d));
    // Android refuses widgets whose pictures are too large; a backdrop loses nothing by this
    float shrink = Math.min(1f, (float) Math.sqrt(900000f / ((float) w * h)));
    w = Math.max(1, Math.round(w * shrink));
    h = Math.max(1, Math.round(h * shrink));
    float corner = corner(context) * shrink, line = Math.max(1f, d * shrink);
    Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
    Canvas canvas = new Canvas(out);
    RectF all = new RectF(0, 0, w, h);
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    p.setShader(
        new LinearGradient(w * .3f, 0, w * .7f, h, theme.raised, theme.dark, Shader.TileMode.CLAMP));
    canvas.drawRoundRect(all, corner, corner, p);
    if (scene != 0) {
      Bitmap picture = BitmapFactory.decodeResource(context.getResources(), scene, unscaled());
      if (picture != null) {
        int layer = canvas.saveLayer(all, null);
        p.setShader(cover(picture, w, h, at));
        canvas.drawRoundRect(all, corner, corner, p);
        // Fades out to the left, where the words are
        p.setShader(
            new LinearGradient(
                w * .12f, 0, w, 0, 0x00000000, alpha(Color.BLACK, strength),
                Shader.TileMode.CLAMP));
        p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
        canvas.drawRect(all, p);
        p.setXfermode(null);
        canvas.restoreToCount(layer);
        picture.recycle();
      }
    }
    p.setShader(null);
    p.setStyle(Paint.Style.STROKE);
    p.setStrokeWidth(line);
    p.setColor(alpha(theme.border, .75f));
    all.inset(line / 2, line / 2);
    canvas.drawRoundRect(all, corner - line / 2, corner - line / 2, p);
    return out;
  }

  /** A picture cut to a square with round corners. */
  static Bitmap tile(Context context, int picture, int sizeDp) {
    int s = Math.round(sizeDp * context.getResources().getDisplayMetrics().density);
    Bitmap from = BitmapFactory.decodeResource(context.getResources(), picture, unscaled());
    Bitmap out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888);
    if (from == null) return out;
    Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    p.setShader(cover(from, s, s, .5f));
    new Canvas(out).drawRoundRect(new RectF(0, 0, s, s), s * .18f, s * .18f, p);
    from.recycle();
    return out;
  }

  private static BitmapFactory.Options unscaled() {
    BitmapFactory.Options o = new BitmapFactory.Options();
    o.inScaled = false;
    return o;
  }

  private static BitmapShader cover(Bitmap picture, int w, int h, float at) {
    float scale = Math.max((float) w / picture.getWidth(), (float) h / picture.getHeight());
    Matrix m = new Matrix();
    m.setScale(scale, scale);
    m.postTranslate(
        (w - picture.getWidth() * scale) * at, (h - picture.getHeight() * scale) * .5f);
    BitmapShader s = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
    s.setLocalMatrix(m);
    return s;
  }
}
