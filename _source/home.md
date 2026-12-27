=== page--index ===
---
layout: default
page_key: "home"
subtitle: Survival Compendium
active_nav: home
strings: [support, calendar, live_data, home_now]
---

{% include structure/search.html search_type="home" %}

{% include home_now.html %}

{% include home_tiles.html %}

{% include structure/search-results.html %}

{% for section in site.home %}
<section class="content-pane" id="{{ section.nav_id }}">
  {{ section.content }}
</section>
{% endfor %}

{% include tip_strip.html %}

{% include credits.html %}

=== collection--home--01 ===
---
title: "Pinned Pages"
nav_id: "pinned-pages"
---

{% assign p = site.data[site.active_lang].content.home_page.pinned %}

<h2>{{ p.title }}</h2>

{% include home_pinned.html %}
