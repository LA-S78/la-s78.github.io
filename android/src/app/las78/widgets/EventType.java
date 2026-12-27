package app.las78.widgets;

/** A calendar event's type (SiteData, from _data/event_types.yml): its icon and scene. */
final class EventType {
  final String id;
  final int icon, scene;
  final String[] names;

  EventType(String id, int icon, int scene, String[] names) {
    this.id = id;
    this.icon = icon;
    this.scene = scene;
    this.names = names;
  }

  /** The stored type, or by the event's name for events from before types were stored. */
  static EventType of(String id, String title) {
    for (EventType t : SiteData.TYPES) if (t.id.equals(id)) return t;
    for (EventType t : SiteData.TYPES)
      for (String n : t.names) if (n.equalsIgnoreCase(title.trim())) return t;
    return null;
  }
}
