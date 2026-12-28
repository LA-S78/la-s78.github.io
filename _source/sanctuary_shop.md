=== guide--en--shops--sanctuary_shop ===
---
layout: guides
title: "Sanctuary Shop"
subtitle: "Sanctuary Shop"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--en--shops--sanctuary_shop--01--explanation ===
---
title: "Explanation"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "en"
order: 1 
---
<div class="img-grid">
<div>
Through construction you can level up your Sanctuary which unlocks room upgrades inside. Copper Coins are earned idly and should be collected every 8 hours. They can be used at the Sanctuary Shop.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Sanctuary Copper Coins" class="blueprint-img">
</div>
</div>

=== pane--en--shops--sanctuary_shop--02--priority ===
---
title: "Priority Purchases"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "en"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Here are the calculated item purchase priorities to clear out the shop efficiently to maximize your progression.
> #### ⚠️ Strategic Buy
> Focus your coins on highly constrained evolution assets first before picking up standard recruitment tickets.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Item</th>
      <th>Used</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Raven Essence</td>
      <td>Monday / Day 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>UR Hero Omni Shard</td>
      <td>Thursday / Day 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>SSR Hero Omni Shard</td>
      <td>Thursday / Day 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Gearstone</td>
      <td>N/A</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Survivor Recruitment Ticket</td>
      <td>Tuesday / Day 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Skill Badge</td>
      <td>Thursday / Day 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Sanctuary Shop" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--en--shops--sanctuary_shop--03--extra ===
---
title: "Extra bonuses"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "en"
order: 3
---

Do not forget to claim tips from the chest to the right of the reception desk, and survivors from the stand to the left of the reception desk.

>#### ⚠️ Note
>
> Walking around the sanctuary seems to provide small amounts of training speed ups, Raven Fruit, and Gearstone.

=== guide--de--shops--sanctuary_shop ===
---
layout: guides
title: "Sanktuarium-Shop"
subtitle: "Sanktuarium-Shop"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--de--shops--sanctuary_shop--01--explanation ===
---
title: "Erklärung"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "de"
order: 1 
---
<div class="img-grid">
<div>
Durch Bauen kannst du dein Sanktuarium aufleveln und damit Upgrades für die Räume im Inneren freischalten. Kupfermünzen kommen von selbst zusammen und sollten alle 8 Stunden eingesammelt werden. Du kannst sie im Sanktuarium-Shop ausgeben.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Sanktuarium-Kupfermünzen" class="blueprint-img">
</div>
</div>

=== pane--de--shops--sanctuary_shop--02--priority ===
---
title: "Was du zuerst kaufst"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "de"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Hier siehst du, in welcher Reihenfolge du die Gegenstände kaufen solltest, um den Shop effizient zu leeren und möglichst schnell voranzukommen.
> #### ⚠️ Klug einkaufen
> Gib deine Münzen zuerst für die sehr knappen Evolutionsmaterialien aus und erst danach für normale Rekrutierungstickets.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Gegenstand</th>
      <th>Wann nutzen</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Rabenessenz</td>
      <td>Montag / Tag 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>UR-Helden-Omni-Splitter</td>
      <td>Donnerstag / Tag 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>SSR-Helden-Omni-Splitter</td>
      <td>Donnerstag / Tag 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Ausrüstungsstein (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Überlebenden-Rekrutierungsticket</td>
      <td>Dienstag / Tag 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Fähigkeitsabzeichen</td>
      <td>Donnerstag / Tag 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Sanktuarium-Shop" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--de--shops--sanctuary_shop--03--extra ===
---
title: "Extra-Boni"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "de"
order: 3
---

Vergiss nicht, das Trinkgeld aus der Kiste rechts vom Empfangstisch und die Überlebenden vom Stand links vom Empfangstisch abzuholen.

>#### ⚠️ Hinweis
>
> Wenn du im Sanktuarium umherläufst, bekommst du anscheinend kleine Mengen an Trainingsbeschleunigern, Rabenfrüchten und Ausrüstungssteinen (Gearstone).

=== guide--es--shops--sanctuary_shop ===
---
layout: guides
title: "Tienda del Santuario"
subtitle: "Tienda del Santuario"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--es--shops--sanctuary_shop--01--explanation ===
---
title: "Explicación"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "es"
order: 1 
---
<div class="img-grid">
<div>
Construyendo puedes subir de nivel tu Santuario, lo que desbloquea mejoras de las salas del interior. Las Monedas de Cobre se ganan de forma pasiva y conviene recogerlas cada 8 horas. Se usan en la Tienda del Santuario.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Monedas de Cobre del Santuario" class="blueprint-img">
</div>
</div>

=== pane--es--shops--sanctuary_shop--02--priority ===
---
title: "Compras prioritarias"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "es"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Aquí están las prioridades de compra calculadas para vaciar la tienda de manera eficiente y maximizar tu progresión.
> #### ⚠️ Compra estratégica
> Gasta tus monedas primero en los materiales de evolución más escasos y después en los tickets de reclutamiento normales.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Artículo</th>
      <th>Cuándo usarlo</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Esencia de Cuervo</td>
      <td>Lunes / Día 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>Fragmento Omni de Héroe UR</td>
      <td>Jueves / Día 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>Fragmento Omni de Héroe SSR</td>
      <td>Jueves / Día 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Piedra de equipo (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Ticket de reclutamiento de superviviente</td>
      <td>Martes / Día 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Insignia de habilidad</td>
      <td>Jueves / Día 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Tienda del Santuario" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--es--shops--sanctuary_shop--03--extra ===
---
title: "Bonificaciones Extra"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "es"
order: 3
---

No olvides recoger las propinas del cofre a la derecha del mostrador de recepción y a los supervivientes del puesto a la izquierda.

>#### ⚠️ Nota
>
> Caminar por el Santuario parece dar pequeñas cantidades de aceleradores de entrenamiento, Frutas de Cuervo y Piedras de equipo (Gearstone).

=== guide--fr--shops--sanctuary_shop ===
---
layout: guides
title: "Boutique du Sanctuaire"
subtitle: "Boutique du Sanctuaire"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--fr--shops--sanctuary_shop--01--explanation ===
---
title: "Explication"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "fr"
order: 1 
---
<div class="img-grid">
<div>
En construisant, vous pouvez améliorer votre Sanctuaire, ce qui débloque l'amélioration des pièces à l'intérieur. Les Pièces de cuivre s'accumulent toutes seules et doivent être récupérées toutes les 8 heures. Elles s'utilisent dans la Boutique du Sanctuaire.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Pièces de cuivre du Sanctuaire" class="blueprint-img">
</div>
</div>

=== pane--fr--shops--sanctuary_shop--02--priority ===
---
title: "Achats prioritaires"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "fr"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Voici les priorités d'achat calculées pour vider efficacement la boutique afin de maximiser votre progression.
> #### ⚠️ Achat Stratégique
> Dépensez d'abord vos pièces pour les matériaux d'évolution les plus rares, puis pour les tickets de recrutement standard.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Objet</th>
      <th>Quand l'utiliser</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Essence de Corbeau</td>
      <td>Lundi / Jour 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>Fragment Omni de Héros UR</td>
      <td>Jeudi / Jour 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>Fragment Omni de Héros SSR</td>
      <td>Jeudi / Jour 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Pierre d'équipement (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Ticket de recrutement de survivant</td>
      <td>Mardi / Jour 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Insigne de compétence</td>
      <td>Jeudi / Jour 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Boutique du Sanctuaire" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--fr--shops--sanctuary_shop--03--extra ===
---
title: "Bonus Extra"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "fr"
order: 3
---

N'oubliez pas de récupérer les pourboires dans le coffre à droite de la réception, et les survivants au stand à gauche de la réception.

>#### ⚠️ Note
>
> Se promener dans le Sanctuaire semble donner de petites quantités d'accélérateurs d'entraînement, de Fruits de Corbeau et de Pierres d'équipement (Gearstone).

=== guide--ru--shops--sanctuary_shop ===
---
layout: guides
title: "Магазин Убежища"
subtitle: "Магазин Убежища"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--ru--shops--sanctuary_shop--01--explanation ===
---
title: "Описание"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "ru"
order: 1 
---
<div class="img-grid">
<div>
С помощью строительства вы можете повышать уровень своего Убежища, что открывает улучшения комнат внутри. Медные монеты накапливаются пассивно, их следует собирать каждые 8 часов. Их можно потратить в Магазине Убежища.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Медные монеты Убежища" class="blueprint-img">
</div>
</div>

=== pane--ru--shops--sanctuary_shop--02--priority ===
---
title: "Приоритеты покупок"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "ru"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Ниже — рассчитанный порядок покупок, который поможет выкупить все в магазине и развиваться как можно быстрее.
> #### ⚠️ Стратегическая покупка
> Сначала тратьте монеты на самые дефицитные материалы для эволюции и только потом на обычные билеты найма.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Предмет</th>
      <th>Когда тратить</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Эссенция Ворона</td>
      <td>Понедельник / День 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>Универсальный осколок героя UR</td>
      <td>Четверг / День 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>Универсальный осколок героя SSR</td>
      <td>Четверг / День 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Камень снаряжения (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Билет найма выжившего</td>
      <td>Вторник / День 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Значок навыка</td>
      <td>Четверг / День 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Магазин Убежища" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--ru--shops--sanctuary_shop--03--extra ===
---
title: "Дополнительные бонусы"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "ru"
order: 3
---

Не забудьте забрать чаевые из сундука справа от стойки регистрации и выживших у стенда слева от нее.

>#### ⚠️ Примечание
>
> Если ходить по Убежищу, можно, похоже, получить немного ускорений тренировки, Плодов Ворона и камней снаряжения (Gearstone).

=== guide--tr--shops--sanctuary_shop ===
---
layout: guides
title: "Sığınak Mağazası"
subtitle: "Sığınak Mağazası"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--tr--shops--sanctuary_shop--01--explanation ===
---
title: "Açıklama"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "tr"
order: 1 
---
<div class="img-grid">
<div>
İnşaat yaparak Sığınağınızın seviyesini yükseltebilir, böylece içerideki oda yükseltmelerinin kilidini açabilirsiniz. Bakır Sikkeler kendiliğinden birikir ve 8 saatte bir toplanmalıdır. Sığınak Mağazası'nda kullanılabilirler.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Sığınak Bakır Sikkeleri" class="blueprint-img">
</div>
</div>

=== pane--tr--shops--sanctuary_shop--02--priority ===
---
title: "Öncelikli Alımlar"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "tr"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Mağazayı verimli şekilde boşaltmak ve en hızlı şekilde ilerlemek için hesaplanmış satın alma öncelikleri aşağıdadır.
> #### ⚠️ Stratejik Satın Alma
> Sikkelerinizi önce en kısıtlı evrim malzemelerine, ardından standart alım biletlerine harcayın.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Öğe</th>
      <th>Ne zaman</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Kuzgun Özü</td>
      <td>Pazartesi / 1. Gün</td>
    </tr>
    <tr>
      <td>2</td>
      <td>UR Kahraman Omni Parçası</td>
      <td>Perşembe / 4. Gün</td>
    </tr>
    <tr>
      <td>3</td>
      <td>SSR Kahraman Omni Parçası</td>
      <td>Perşembe / 4. Gün</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Ekipman Taşı (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Hayatta Kalan Alım Bileti</td>
      <td>Salı / 2. Gün</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Yetenek Rozeti</td>
      <td>Perşembe / 4. Gün</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Sığınak Mağazası" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--tr--shops--sanctuary_shop--03--extra ===
---
title: "Ekstra Bonuslar"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "tr"
order: 3
---

Resepsiyon masasının sağındaki sandıktan bahşişleri ve resepsiyon masasının solundaki stanttan hayatta kalanları almayı unutmayın.

>#### ⚠️ Not
>
> Sığınakta dolaşmak az miktarda eğitim hızlandırması, Kuzgun Meyvesi ve Ekipman Taşı (Gearstone) veriyor gibi görünüyor.

=== guide--uk--shops--sanctuary_shop ===
---
layout: guides
title: "Магазин Сховища"
subtitle: "Магазин Сховища"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--uk--shops--sanctuary_shop--01--explanation ===
---
title: "Пояснення"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "uk"
order: 1 
---
<div class="img-grid">
<div>
Завдяки будівництву ви можете підвищувати рівень свого Сховища, що відкриває покращення кімнат усередині. Мідні монети накопичуються пасивно, і їх слід збирати кожні 8 годин. Їх можна використовувати в Магазині Сховища.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Мідні монети Сховища" class="blueprint-img">
</div>
</div>

=== pane--uk--shops--sanctuary_shop--02--priority ===
---
title: "Пріоритети покупок"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "uk"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Нижче — розрахований порядок покупок, який допоможе викупити все в магазині й розвиватися якнайшвидше.
> #### ⚠️ Стратегічна Покупка
> Спершу витрачайте монети на найдефіцитніші матеріали для еволюції й лише потім на звичайні квитки найму.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Предмет</th>
      <th>Коли витрачати</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Есенція Ворона</td>
      <td>Понеділок / День 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>Універсальний осколок героя UR</td>
      <td>Четверг / День 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>Универсальний осколок героя SSR</td>
      <td>Четверг / День 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Камінь спорядження (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Квиток найму вцілілого</td>
      <td>Вівторок / День 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Значок навички</td>
      <td>Четверг / День 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Магазин Сховища" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--uk--shops--sanctuary_shop--03--extra ===
---
title: "Додаткові бонуси"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "uk"
order: 3
---

Не забудьте забрати чайові зі скрині праворуч від стійки реєстрації та вцілілих біля стенда ліворуч від неї.

>#### ⚠️ Примітка
>
> Якщо ходити Сховищем, можна, схоже, отримати трохи прискорювачів тренування, Плодів Ворона та каменів спорядження (Gearstone).

=== guide--it--shops--sanctuary_shop ===
---
layout: guides
title: "Negozio Santuario"
subtitle: "Negozio Santuario"
active_nav: guides
guide_id: "sanctuary_shop"
nav_links:
  - name_key: "sanctuary_shop_explanation"
    url: "#explanation"
  - name_key: "sanctuary_shop_priority"
    url: "#priority"
  - name_key: "sanctuary_shop_extra"
    url: "#extra"
dialogs:
  - dialogs/guides/shops/sanctuary_shop.html
---

{% for pane in site.guide_panes %}
{% if pane.path contains 'sancshop/' and pane.lang == page.lang %}
<section class="content-pane" id="{{ pane.nav_id }}">
{{ pane.content }}
</section>
{% endif %}
{% endfor %}

=== pane--it--shops--sanctuary_shop--01--explanation ===
---
title: "Spiegazione"
nav_id: "explanation"
parent_guide: "sanctuary_shop"
lang: "it"
order: 1 
---
<div class="img-grid">
<div>
Costruendo puoi far salire di livello il tuo Santuario, sbloccando i potenziamenti delle stanze interne. Le Monete di Rame si accumulano da sole e vanno raccolte ogni 8 ore. Si usano nel Negozio Santuario.
</div>
<div>
<img src="/images/guides/sanctuary-shop2.png" alt="Monete di Rame del Santuario" class="blueprint-img">
</div>
</div>

=== pane--it--shops--sanctuary_shop--02--priority ===
---
title: "Acquisti prioritari"
nav_id: "priority"
parent_guide: "sanctuary_shop"
lang: "it"
order: 2
---
<div class="img-grid">
<div>
<div markdown="1">
Di seguito sono elencate le priorità di acquisto calcolate per svuotare il negozio in modo efficiente e massimizzare la tua progressione.
> #### ⚠️ Acquisto Strategico
> Spendi le monete prima per i materiali di evoluzione più scarsi e solo dopo per i normali biglietti di reclutamento.
</div>
<table>
  <thead>
    <tr>
      <th>#</th>
      <th>Articolo</th>
      <th>Quando usarlo</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>1</td>
      <td>Essenza del Corvo</td>
      <td>Lunedì / Giorno 1</td>
    </tr>
    <tr>
      <td>2</td>
      <td>Frammento Omni Eroe UR</td>
      <td>Giovedì / Giorno 4</td>
    </tr>
    <tr>
      <td>3</td>
      <td>Frammento Omni Eroe SSR</td>
      <td>Giovedì / Giorno 4</td>
    </tr>
    <tr>
      <td>4</td>
      <td>Pietra dell'equipaggiamento (Gearstone)</td>
      <td>–</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Biglietto di reclutamento superstite</td>
      <td>Martedì / Giorno 2</td>
    </tr>
    <tr>
      <td>6</td>
      <td>Distintivo abilità</td>
      <td>Giovedì / Giorno 4</td>
    </tr>
  </tbody>
</table>
</div>
<div>
<img src="/images/guides/sanctuary-shop.webp" alt="Negozio Santuario" class="blueprint-img" onclick="document.getElementById('sanctuary-shopZoom').showModal()" style="cursor: pointer;">
</div>
</div>

=== pane--it--shops--sanctuary_shop--03--extra ===
---
title: "Bonus Extra"
nav_id: "extra"
parent_guide: "sanctuary_shop"
lang: "it"
order: 3
---

Non dimenticare di ritirare le mance dal forziere a destra del banco della reception e i superstiti dallo stand a sinistra.

>#### ⚠️ Nota
>
> Camminare per il Santuario sembra dare piccole quantità di acceleratori di addestramento, Frutti del Corvo e Pietre dell'equipaggiamento (Gearstone).