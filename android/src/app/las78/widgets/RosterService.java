package app.las78.widgets;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;

/** Gives the Home screen the roster's rows as its list is scrolled. */
public class RosterService extends RemoteViewsService {
  /** `narrow`: one number a row. A different address for each, as Android keeps the first answer. */
  static Intent of(Context context, int id, boolean narrow) {
    return new Intent(context, RosterService.class)
        .setData(Uri.fromParts("roster", "" + id, narrow ? "narrow" : null));
  }

  @Override
  public RemoteViewsFactory onGetViewFactory(Intent intent) {
    Uri of = intent.getData();
    return new Rows(
        this, Integer.parseInt(of.getSchemeSpecificPart()), "narrow".equals(of.getFragment()));
  }

  static final class Rows implements RemoteViewsFactory {
    private final Context context;
    private final int id;
    private final boolean narrow;
    private int sort;
    private List<Roster.Member> members = new ArrayList<Roster.Member>();
    private Roster roster;
    private Theme theme;

    Rows(Context context, int id, boolean narrow) {
      this.context = context;
      this.id = id;
      this.narrow = narrow;
    }

    @Override
    public void onCreate() {}

    /** Asked for again whenever the widget is drawn. */
    @Override
    public void onDataSetChanged() {
      long now = System.currentTimeMillis();
      theme = new Settings(context).theme(Widgets.day(now));
      roster = Roster.load(context, now);
      sort = TabbedWidget.get(context, TabbedWidget.SORT, id);
      members = roster == null ? new ArrayList<Roster.Member>() : roster.sorted(sort);
    }

    @Override
    public RemoteViews getViewAt(int i) {
      // (the list may have been shortened meanwhile)
      return i < members.size() ? roster.row(context, theme, members.get(i), narrow ? sort : -1) : null;
    }

    @Override
    public int getCount() {
      return members.size();
    }

    @Override
    public RemoteViews getLoadingView() {
      return null;
    }

    @Override
    public int getViewTypeCount() {
      return 1;
    }

    @Override
    public long getItemId(int i) {
      return i;
    }

    @Override
    public boolean hasStableIds() {
      return false;
    }

    @Override
    public void onDestroy() {}
  }
}
