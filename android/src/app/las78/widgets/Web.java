package app.las78.widgets;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Requests to the site. Not on the main thread. */
final class Web {
  static String site = "https://la-s78.app";
  private static final int MAX_BYTES = 4 * 1024 * 1024;

  static final class Answer {
    int status;
    String text;
  }

  private Web() {}

  /** `access`: a signed-in phone's token, or null. */
  static Answer calendar(String access) throws IOException {
    HttpURLConnection c = open("/api/calendar");
    if (access != null) c.setRequestProperty("X-Phone-Access", access);
    return answer(c);
  }

  /** The app's newest version (the site's _deploy/android-app.json). */
  static Answer newest() throws IOException {
    return answer(open("/android-app.json"));
  }

  /** The map or the standings (`scope`), as anyone may see them. */
  static Answer state(String scope) throws IOException {
    return answer(open("/api/state?scope=" + scope));
  }

  static Answer post(JSONObject body) throws IOException {
    HttpURLConnection c = open("/api/verify");
    c.setDoOutput(true);
    c.setRequestProperty("Content-Type", "application/json");
    OutputStream out = c.getOutputStream();
    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
    out.close();
    return answer(c);
  }

  private static HttpURLConnection open(String path) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(site + path).openConnection();
    c.setConnectTimeout(15000);
    c.setReadTimeout(15000);
    c.setInstanceFollowRedirects(false); // a key or token goes to the site only
    c.setRequestProperty("Accept", "application/json");
    c.setRequestProperty("User-Agent", "LA-S78-Widgets");
    return c;
  }

  private static Answer answer(HttpURLConnection c) throws IOException {
    try {
      Answer a = new Answer();
      a.status = c.getResponseCode();
      InputStream in = a.status < 400 ? c.getInputStream() : c.getErrorStream();
      ByteArrayOutputStream all = new ByteArrayOutputStream();
      byte[] part = new byte[16384];
      for (int n; in != null && (n = in.read(part)) > 0; ) {
        all.write(part, 0, n);
        if (all.size() > MAX_BYTES) throw new IOException("The answer is too long");
      }
      a.text = new String(all.toByteArray(), StandardCharsets.UTF_8);
      return a;
    } finally {
      c.disconnect();
    }
  }
}
