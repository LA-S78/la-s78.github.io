=== guide--en--events--survival ===
---
layout: guides
title: Survival Battle
subtitle: Survival Battle
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--en--events--survival--01--explanation ===
---
title: "Survival Battle Explanation"
nav_id: "explanation"
parent_guide: "survival"
lang: "en"
order: 1
---

Survival Battle is a daily event with 12 participants from different servers grouped by similiar Sanctuary levels. The event is broken up into 4 hour increments of varied ways to score points. The first ranked player at the end of the event earns points towards their servers Kingdom War which helps gain the right to invade their opponents.

> #### ⚠️ Tips
> * Line up your Duel point scoring with Survival Battle to get double rewards and easy points. 
> * Construction and Research can be started at any time, spend enough in speed ups daily to earn points for your Survival battle and save the rest for the correct Duel day
> * Points awarded for research and construction completion are more beneificial for alliance duel ( Survival battle 1 point : 1 might increase, Alliance Duel 10 points : 1 might increase(increases with alliance duel research up to 30 point :1 might)).

=== pane--en--events--survival--02--schedule ===
---
title: "Survival Battle Schedule"
nav_id: "schedule"
parent_guide: "survival"
lang: "en"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Please Note
> 
> The schedule's days are based on the Alliance Duel calendar, **NOT** the Survival Battle calendar.

=== pane--en--events--survival--03--reference ===
---
title: "Points Reference"
nav_id: "reference"
parent_guide: "survival"
lang: "en"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--de--events--survival ===
---
layout: guides
title: "Überlebenskampf"
subtitle: "Überlebenskampf"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--de--events--survival--01--explanation ===
---
title: "Der Überlebenskampf erklärt"
nav_id: "explanation"
parent_guide: "survival"
lang: "de"
order: 1
---

Der Überlebenskampf ist ein tägliches Event mit 12 Teilnehmern von verschiedenen Servern, die nach ähnlichem Sanktuarium-Level gruppiert werden. Das Event ist in 4-Stunden-Abschnitte unterteilt, in denen es auf unterschiedliche Weise Punkte gibt. Wer am Ende auf dem ersten Platz steht, verdient Punkte für den Königreichskrieg seines Servers. Sie helfen dabei, das Recht zur Invasion des Gegners zu gewinnen.

> #### ⚠️ Tipps
> * Stimme deine Duell-Aufgaben mit dem Überlebenskampf ab, um doppelte Belohnungen und leichte Punkte zu bekommen.
> * Bau und Forschung kannst du jederzeit starten. Setze täglich genug Beschleuniger ein, um Punkte für deinen Überlebenskampf zu verdienen, und spare den Rest für den passenden Duell-Tag auf.
> * Die Punkte für abgeschlossene Forschung und Bauten bringen im Allianz-Duell mehr (Überlebenskampf: 1 Punkt je 1 Macht, Allianz-Duell: 10 Punkte je 1 Macht; mit der Allianz-Duell-Forschung bis zu 30 Punkte je 1 Macht).

=== pane--de--events--survival--02--schedule ===
---
title: "Zeitplan für den Überlebenskampf"
nav_id: "schedule"
parent_guide: "survival"
lang: "de"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Bitte beachten
> 
> Die Tage im Zeitplan richten sich nach dem Kalender des Allianz-Duells, **NICHT** nach dem des Überlebenskampfes.

=== pane--de--events--survival--03--reference ===
---
title: "Punkteübersicht"
nav_id: "reference"
parent_guide: "survival"
lang: "de"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--es--events--survival ===
---
layout: guides
title: "Batalla de Supervivencia"
subtitle: "Batalla de Supervivencia"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--es--events--survival--01--explanation ===
---
title: "Explicación de la Batalla de Supervivencia"
nav_id: "explanation"
parent_guide: "survival"
lang: "es"
order: 1
---

La Batalla de Supervivencia es un evento diario con 12 participantes de diferentes servidores, agrupados por niveles de Santuario similares. El evento se divide en tramos de 4 horas con distintas formas de sumar puntos. El jugador que queda en primer lugar al final del evento gana puntos para la Guerra de Reinos de su servidor, lo que ayuda a obtener el derecho de invadir al rival.

> #### ⚠️ Consejos
> * Haz coincidir tus puntos del Duelo con la Batalla de Supervivencia para conseguir el doble de recompensas y puntos fáciles.
> * La construcción y la investigación se pueden iniciar en cualquier momento. Gasta cada día los aceleradores suficientes para ganar puntos en tu Batalla de Supervivencia y guarda el resto para el día de Duelo correcto.
> * Los puntos por completar investigaciones y construcciones rinden más en el Duelo de Alianzas (Batalla de Supervivencia: 1 punto por cada 1 de Poder; Duelo de Alianzas: 10 puntos por cada 1 de Poder, y hasta 30 con la investigación del Duelo de Alianzas).

=== pane--es--events--survival--02--schedule ===
---
title: "Horario de la Batalla de Supervivencia"
nav_id: "schedule"
parent_guide: "survival"
lang: "es"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Ten en cuenta
> 
> Los días del horario se basan en el calendario del Duelo de Alianzas, **NO** en el calendario de la Batalla de Supervivencia.

=== pane--es--events--survival--03--reference ===
---
title: "Tabla de puntos"
nav_id: "reference"
parent_guide: "survival"
lang: "es"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--fr--events--survival ===
---
layout: guides
title: "Bataille de Survie"
subtitle: "Bataille de Survie"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--fr--events--survival--01--explanation ===
---
title: "Explication de la Bataille de Survie"
nav_id: "explanation"
parent_guide: "survival"
lang: "fr"
order: 1
---

La Bataille de Survie est un événement quotidien réunissant 12 participants de différents serveurs, regroupés par niveaux de Sanctuaire similaires. L'événement est divisé en tranches de 4 heures, avec différentes manières de marquer des points. Le joueur classé premier à la fin de l'événement gagne des points pour la Guerre des Royaumes de son serveur, ce qui aide à obtenir le droit d'envahir l'adversaire.

> #### ⚠️ Astuces
> * Faites coïncider vos points de Duel avec la Bataille de Survie pour obtenir des récompenses doubles et des points faciles.
> * La construction et la recherche peuvent être lancées à tout moment. Dépensez chaque jour assez d'accélérateurs pour gagner des points dans votre Bataille de Survie et gardez le reste pour le bon jour de Duel.
> * Les points des recherches et des constructions terminées rapportent davantage dans le Duel d'Alliances (Bataille de Survie : 1 point pour 1 de Puissance ; Duel d'Alliances : 10 points pour 1 de Puissance, et jusqu'à 30 avec la recherche du Duel d'Alliances).

=== pane--fr--events--survival--02--schedule ===
---
title: "Calendrier de la Bataille de Survie"
nav_id: "schedule"
parent_guide: "survival"
lang: "fr"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Veuillez noter
> 
> Les jours du calendrier sont basés sur le calendrier du Duel d'Alliances, et **NON** sur celui de la Bataille de Survie.

=== pane--fr--events--survival--03--reference ===
---
title: "Tableau des points"
nav_id: "reference"
parent_guide: "survival"
lang: "fr"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--it--events--survival ===
---
layout: guides
title: "Battaglia di Sopravvivenza"
subtitle: "Battaglia di Sopravvivenza"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--it--events--survival--01--explanation ===
---
title: "Spiegazione della Battaglia di Sopravvivenza"
nav_id: "explanation"
parent_guide: "survival"
lang: "it"
order: 1
---

La Battaglia di Sopravvivenza è un evento giornaliero con 12 partecipanti di server diversi, raggruppati per livelli di Santuario simili. L'evento è suddiviso in fasce di 4 ore, ognuna con un modo diverso di guadagnare punti. Il giocatore primo in classifica alla fine dell'evento guadagna punti per la Guerra tra Regni del proprio server, il che aiuta a ottenere il diritto di invadere gli avversari.

> #### ⚠️ Consigli
> * Fai coincidere i punti del Duello con la Battaglia di Sopravvivenza per ottenere doppie ricompense e punti facili.
> * Costruzione e ricerca possono essere avviate in qualsiasi momento. Spendi ogni giorno abbastanza acceleratori per guadagnare punti nella tua Battaglia di Sopravvivenza e conserva il resto per il giorno giusto del Duello.
> * I punti per ricerche e costruzioni completate rendono di più nel Duello tra Alleanze (Battaglia di Sopravvivenza: 1 punto per 1 di Potenza; Duello tra Alleanze: 10 punti per 1 di Potenza, fino a 30 con la ricerca del Duello tra Alleanze).

=== pane--it--events--survival--02--schedule ===
---
title: "Programma della Battaglia di Sopravvivenza"
nav_id: "schedule"
parent_guide: "survival"
lang: "it"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Nota Bene
> 
> I giorni del programma seguono il calendario del Duello tra Alleanze, **NON** quello della Battaglia di Sopravvivenza.

=== pane--it--events--survival--03--reference ===
---
title: "Tabella dei punti"
nav_id: "reference"
parent_guide: "survival"
lang: "it"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--ru--events--survival ===
---
layout: guides
title: "Битва за выживание"
subtitle: "Битва за выживание"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--ru--events--survival--01--explanation ===
---
title: "Описание Битвы за выживание"
nav_id: "explanation"
parent_guide: "survival"
lang: "ru"
order: 1
---

Битва за выживание — это ежедневное событие с 12 участниками с разных серверов, сгруппированными по похожему уровню Убежища. Событие разбито на 4-часовые отрезки с разными способами набора очков. Игрок, занявший первое место в конце события, приносит очки своему серверу в Войне Королевств, что помогает получить право на вторжение к противнику.

> #### ⚠️ Советы
> * Совмещайте набор очков в Дуэли с Битвой за выживание, чтобы получать двойные награды и легкие очки.
> * Строительство и исследования можно начинать в любое время. Каждый день тратьте достаточно ускорений, чтобы заработать очки в Битве за выживание, а остальные берегите для нужного дня Дуэли.
> * Очки за завершенные исследования и строительство выгоднее получать в Дуэли Альянсов (Битва за выживание: 1 очко за 1 мощи; Дуэль Альянсов: 10 очков за 1 мощи, а с исследованиями Дуэли Альянсов до 30).

=== pane--ru--events--survival--02--schedule ===
---
title: "Расписание Битвы за выживание"
nav_id: "schedule"
parent_guide: "survival"
lang: "ru"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Обратите внимание
> 
> Дни в расписании указаны по календарю Дуэли Альянсов, а **НЕ** Битвы за выживание.

=== pane--ru--events--survival--03--reference ===
---
title: "Таблица очков"
nav_id: "reference"
parent_guide: "survival"
lang: "ru"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--tr--events--survival ===
---
layout: guides
title: "Hayatta Kalma Savaşı"
subtitle: "Hayatta Kalma Savaşı"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--tr--events--survival--01--explanation ===
---
title: "Hayatta Kalma Savaşı Açıklaması"
nav_id: "explanation"
parent_guide: "survival"
lang: "tr"
order: 1
---

Hayatta Kalma Savaşı, Sığınak seviyeleri birbirine yakın, farklı sunuculardan 12 katılımcının yer aldığı günlük bir etkinliktir. Etkinlik, her birinde farklı şekilde puan kazanılan 4 saatlik dilimlere ayrılır. Etkinliği birinci bitiren oyuncu, sunucusunun Krallık Savaşı için puan kazanır; bu da rakibi istila etme hakkını elde etmeye yardımcı olur.

> #### ⚠️ İpuçları
> * Çifte ödül ve kolay puan için Düello puanlarınızı Hayatta Kalma Savaşı ile aynı zamana denk getirin.
> * İnşaat ve araştırma her an başlatılabilir. Hayatta Kalma Savaşınızda puan kazanmaya yetecek kadar hızlandırmayı her gün harcayın, kalanını doğru Düello gününe saklayın.
> * Tamamlanan araştırma ve inşaatların puanı İttifak Düellosu'nda daha avantajlıdır (Hayatta Kalma Savaşı: 1 Güç artışı için 1 puan; İttifak Düellosu: 1 Güç artışı için 10 puan, İttifak Düellosu araştırmasıyla 30 puana kadar).

=== pane--tr--events--survival--02--schedule ===
---
title: "Hayatta Kalma Savaşı Programı"
nav_id: "schedule"
parent_guide: "survival"
lang: "tr"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Lütfen Dikkat
> 
> Programdaki günler Hayatta Kalma Savaşı takvimine **DEĞİL**, İttifak Düellosu takvimine göredir.

=== pane--tr--events--survival--03--reference ===
---
title: "Puan Tablosu"
nav_id: "reference"
parent_guide: "survival"
lang: "tr"
order: 3
---

{% include points_reference.html lang=page.lang %}

=== guide--uk--events--survival ===
---
layout: guides
title: "Битва за виживання"
subtitle: "Битва за виживання"
active_nav: guides
guide_id: "survival"
nav_links:
  - name_key: "survival_explanation"
    url: "#explanation"
  - name_key: "survival_schedule"
    url: "#schedule"
  - name_key: "survival_reference"
    url: "#reference"
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'survival/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--uk--events--survival--01--explanation ===
---
title: "Опис Битви за виживання"
nav_id: "explanation"
parent_guide: "survival"
lang: "uk"
order: 1
---

Битва за виживання — це щоденна подія з 12 учасниками з різних серверів, згрупованими за схожим рівнем Сховища. Подія поділена на 4-годинні відрізки з різними способами набору очок. Гравець, який посів перше місце наприкінці події, приносить очки своєму серверу у Війні Королівств, що допомагає отримати право на вторгнення до суперника.

> #### ⚠️ Поради
> * Поєднуйте набір очок у Дуелі з Битвою за виживання, щоб отримувати подвійні нагороди та легкі очки.
> * Будівництво та дослідження можна починати будь-коли. Щодня витрачайте достатньо прискорювачів, щоб заробити очки у Битві за виживання, а решту бережіть для потрібного дня Дуелі.
> * Очки за завершені дослідження та будівництво вигідніше отримувати в Дуелі Альянсів (Битва за виживання: 1 очко за 1 могутності; Дуель Альянсів: 10 очок за 1 могутності, а з дослідженнями Дуелі Альянсів до 30).

=== pane--uk--events--survival--02--schedule ===
---
title: "Розклад Битви за виживання"
nav_id: "schedule"
parent_guide: "survival"
lang: "uk"
order: 2
---

{% include survival_schedule.html %}

> #### ⚠️ Зверніть увагу
> 
> Дні в розкладі вказані за календарем Дуелі Альянсів, а **НЕ** Битви за виживання.

=== pane--uk--events--survival--03--reference ===
---
title: "Таблиця очок"
nav_id: "reference"
parent_guide: "survival"
lang: "uk"
order: 3
---

{% include points_reference.html lang=page.lang %}