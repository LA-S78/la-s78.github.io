package app.las78.widgets;

/** One of the site's themes: the colours the widgets use (SiteData, from the site's CSS). */
final class Theme {
  final String id, name;
  final int raised, dark, card, border, text, muted, accent, heading;

  Theme(
      String id, String name, int raised, int dark, int card, int border, int text, int muted,
      int accent, int heading) {
    this.id = id;
    this.name = name;
    this.raised = raised;
    this.dark = dark;
    this.card = card;
    this.border = border;
    this.text = text;
    this.muted = muted;
    this.accent = accent;
    this.heading = heading;
  }

  static Theme byId(String id) {
    for (Theme t : SiteData.THEMES) if (t.id.equals(id)) return t;
    return SiteData.THEMES[0];
  }
}
