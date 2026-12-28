package androidx.browser.customtabs;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.RemoteException;
import app.las78.widgets.SiteLink;

/**
 * Where the browser hands over the page's messages (SiteLink). It looks for this exact name. Any
 * app may call it, so a message counts only with the SiteLink that this app gave the browser.
 */
public class PostMessageService extends Service {
  private static final String NAME = "android.support.customtabs.IPostMessageService";
  private static final int ON_MESSAGE = 2;

  private final Binder binder =
      new Binder() {
        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags)
            throws RemoteException {
          if (code < FIRST_CALL_TRANSACTION || code > LAST_CALL_TRANSACTION)
            return super.onTransact(code, data, reply, flags);
          data.enforceInterface(NAME);
          IBinder link = data.readStrongBinder();
          if (code == FIRST_CALL_TRANSACTION + ON_MESSAGE && link instanceof SiteLink)
            ((SiteLink) link).message(data.readString());
          if (reply != null) reply.writeNoException();
          return true;
        }
      };

  @Override
  public void onCreate() {
    super.onCreate();
    binder.attachInterface(null, NAME);
  }

  @Override
  public IBinder onBind(Intent intent) {
    return binder;
  }
}
