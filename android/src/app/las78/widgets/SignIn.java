package app.las78.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The person's sign-in, which adds their alliance's own events (the site's api/_phone_widgets.js).
 * The browser does the signing in: this app only ever gets a key that can read the calendar and,
 * for an R4 or R5, their alliance's officers' summary. It swaps the key about once a day for an
 * access token, and the site can cancel it.
 */
final class SignIn {
  /** Said in the app's settings after a sign-in that the site ended or couldn't use. */
  static final String ENDED = "You're signed out. Sign in again to see your alliance's events.";
  static final String NO_ALLIANCE = "No alliance was found for your Discord account.";

  private final SharedPreferences prefs;

  SignIn(Context context) {
    prefs = context.getSharedPreferences("sign_in", Context.MODE_PRIVATE);
  }

  /** The key, or "" when signed out. */
  String key() {
    return prefs.getString("key", "");
  }

  /** The person's alliance as last heard, or "". */
  String alliance() {
    return prefs.getString("alliance", "");
  }

  String note() {
    return prefs.getString("note", "");
  }

  /** Starts a sign-in: the page to open. Its secret stays here. */
  Uri begin() {
    byte[] b = new byte[32];
    new SecureRandom().nextBytes(b);
    String secret = text(b);
    prefs.edit().putString("secret", secret).apply();
    return Uri.parse("https://la-s78.app/widgets.html")
        .buildUpon()
        .appendQueryParameter("connect", challenge(secret))
        .build();
  }

  static String challenge(String secret) {
    try {
      return text(
          MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e); // every Android has it
    }
  }

  private static String text(byte[] b) {
    return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
  }

  /** Back from the page with its code. False when the code can't be used (any more). */
  boolean finish(String code) throws IOException, JSONException {
    String secret = prefs.getString("secret", "");
    // (No sign-in under way: Android can hand over the same address again later)
    if (secret.isEmpty() || code == null) return !key().isEmpty();
    Web.Answer a =
        Web.post(new JSONObject().put("phone", "claim").put("code", code).put("secret", secret));
    if (a.status == 401 || a.status == 400) return false;
    if (a.status != 200) throw new IOException("HTTP " + a.status);
    JSONObject o = new JSONObject(a.text);
    prefs.edit().clear().putString("key", o.getString("key")).apply();
    keep(o);
    return true;
  }

  private void keep(JSONObject o) throws JSONException {
    prefs
        .edit()
        .putString("access", o.getString("access"))
        .putLong("access_until", System.currentTimeMillis() + o.getLong("lasts") - 60000)
        .putString("alliance", o.getString("alliance"))
        .remove("note")
        .apply();
  }

  /** What to show the calendar for the alliance's events, or null for the server's alone. */
  String access() throws IOException, JSONException {
    String key = key();
    if (key.isEmpty()) return null;
    long left = prefs.getLong("access_until", 0) - System.currentTimeMillis();
    // (longer than a token lasts: the phone's clock was put back)
    if (left > 0 && left <= Duel.DAY) return prefs.getString("access", null);
    Web.Answer a = Web.post(new JSONObject().put("phone", "renew").put("key", key));
    if (!key.equals(key())) return null; // signed out meanwhile
    if (a.status == 401) {
      end();
      return null;
    }
    if (a.status == 403) {
      prefs.edit().remove("access").remove("access_until").remove("alliance")
          .putString("note", NO_ALLIANCE).apply();
      return null; // asked again next time: they may have an alliance by then
    }
    if (a.status != 200) throw new IOException("HTTP " + a.status);
    keep(new JSONObject(a.text));
    return prefs.getString("access", null);
  }

  /** The site no longer knows this phone's key. */
  void end() {
    prefs.edit().clear().putString("note", ENDED).apply();
  }

  /** The calendar refused the token: a new one next time. */
  void dropAccess() {
    prefs.edit().remove("access_until").apply();
  }

  /** Signs out here at once; the key to cancel on the site is returned. */
  String forget() {
    String key = key();
    prefs.edit().clear().apply();
    return key;
  }

  static void cancel(String key) throws IOException, JSONException {
    Web.post(new JSONObject().put("phone", "cancel").put("key", key));
  }
}
