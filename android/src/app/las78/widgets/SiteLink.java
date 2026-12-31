package app.las78.widgets;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Parcel;
import android.os.Parcelable;
import android.os.RemoteException;
import android.util.Log;

/**
 * The link to the browser that shows the site inside this app (a "Trusted Web Activity"): what
 * Google's androidx.browser library does, written by hand as the app uses no libraries. One
 * SiteLink is one session. The numbers are the methods' ids in that library's
 * ICustomTabsService, ICustomTabsCallback and IPostMessageService .aidl files.
 *
 * <p>The browser checks /.well-known/assetlinks.json on the site to see that the app may show it
 * without an address bar. The page gets a port (js/main.js, js/android-app.js) and sends its
 * theme through it.
 */
public final class SiteLink extends Binder {
  static final String SERVICE = "android.support.customtabs.action.CustomTabsService";
  static final String FULL_SCREEN = "androidx.browser.trusted.category.TrustedWebActivities";
  private static final String TABS = "android.support.customtabs.ICustomTabsService";
  private static final String CALLBACK = "android.support.customtabs.ICustomTabsCallback";
  private static final Uri SITE = Uri.parse("https://la-s78.app");
  private static final int NEW_SESSION = 2, VALIDATE = 8, REQUEST_CHANNEL = 10;
  private static final int ON_NAVIGATION = 1, ON_MESSAGE = 4, ON_VALIDATED = 5;
  private static final int USE_AS_ORIGIN = 1, NAVIGATION_FINISHED = 2;

  private final Context context;
  private final IBinder browser;
  private boolean trusted, loaded;

  SiteLink(Context context, IBinder browser) {
    this.context = context.getApplicationContext();
    this.browser = browser;
    attachInterface(null, CALLBACK);
  }

  /** Starts the session. False when the browser won't. */
  boolean open() {
    return call(NEW_SESSION, null);
  }

  /** The page, full screen in the browser `name`, as part of this app. */
  Intent page(Uri at, String name, int color) {
    Bundle extras = new Bundle();
    extras.putBinder("android.support.customtabs.extra.SESSION", this);
    extras.putBoolean("android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true);
    extras.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", color);
    extras.putInt("androidx.browser.customtabs.extra.NAVIGATION_BAR_COLOR", color);
    return new Intent(Intent.ACTION_VIEW, at).setPackage(name).putExtras(extras);
  }

  /** Asks the browser to check that the site and this app belong together, for the page's port. */
  void validate() {
    call(
        VALIDATE,
        new Arguments() {
          @Override
          public void write(Parcel p) {
            p.writeInt(USE_AS_ORIGIN);
            object(p, SITE);
            object(p, new Bundle());
          }
        });
  }

  private void requestChannel() {
    call(
        REQUEST_CHANNEL,
        new Arguments() {
          @Override
          public void write(Parcel p) {
            object(p, SITE);
            Bundle to = new Bundle();
            to.putParcelable("target_origin", SITE); // the port goes to no other site's page
            object(p, to);
          }
        });
  }

  private interface Arguments {
    void write(Parcel p);
  }

  private static void object(Parcel p, Parcelable o) {
    p.writeInt(1); // not null
    o.writeToParcel(p, 0);
  }

  /** Each of these methods takes this session first and answers yes or no. */
  private boolean call(int method, Arguments more) {
    Parcel data = Parcel.obtain(), reply = Parcel.obtain();
    try {
      data.writeInterfaceToken(TABS);
      data.writeStrongBinder(this);
      if (more != null) more.write(data);
      if (!browser.transact(FIRST_CALL_TRANSACTION + method, data, reply, 0)) return false;
      reply.readException();
      return reply.readInt() != 0;
    } catch (RemoteException | RuntimeException e) {
      Log.w("LA-S78", "Browser link: " + e);
      return false;
    } finally {
      data.recycle();
      reply.recycle();
    }
  }

  /** What the browser says. It has other events too, which are taken and ignored. */
  @Override
  protected boolean onTransact(int code, Parcel data, Parcel reply, int flags)
      throws RemoteException {
    if (code < FIRST_CALL_TRANSACTION || code > LAST_CALL_TRANSACTION)
      return super.onTransact(code, data, reply, flags);
    data.enforceInterface(CALLBACK);
    switch (code - FIRST_CALL_TRANSACTION) {
      case ON_NAVIGATION:
        if (data.readInt() == NAVIGATION_FINISHED) ready(false, true);
        break;
      case ON_MESSAGE:
        message(data.readString());
        break;
      case ON_VALIDATED:
        int relation = data.readInt();
        if (data.readInt() != 0) Uri.CREATOR.createFromParcel(data);
        if (relation == USE_AS_ORIGIN && data.readInt() != 0) ready(true, false);
        break;
      default:
    }
    if (reply != null) reply.writeNoException();
    return true;
  }

  /**
   * Asked again after each page, though a browser may give a port only to the first: the
   * others use a link (ThemeActivity).
   */
  private void ready(boolean nowTrusted, boolean nowLoaded) {
    boolean ask;
    synchronized (this) {
      trusted |= nowTrusted;
      loaded |= nowLoaded;
      ask = trusted && loaded;
    }
    if (ask) requestChannel();
  }

  /** From the page, also through PostMessageService. */
  public void message(String text) {
    if (new Settings(context).keepSiteTheme(text)) Widgets.drawAll(context);
  }
}
