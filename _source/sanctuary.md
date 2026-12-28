=== guide--en--strategy--sanctuary ===
---
layout: guides
title: "Sanctuary Guide"
subtitle: "Leveling Guide"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--en--strategy--sanctuary--01--strategy ===
---
title: "Progression Strategy"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "en"
order: 1
---

Racing to Sanctuary Level 30 is the primary goal for long-term account strength, but rushing without planning causes "bottlenecks."

> #### ⚠️ Priority Intel
> 
> **Never start an upgrade without checking your prerequisites first.** You don't want to save 2 days of resources only to realize you forgot to level up the Laboratory or Training Grounds.

The progression shifts around Level 20. Before 20, progress is straightforward. After 20, you must prioritize the specific "Required Buildings" list, as these will become your primary time-sinks.

=== pane--en--strategy--sanctuary--02--prereqs ===
---
title: "Level Prerequisites Chart"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "en"
order: 2
---

Use the chart below to plan your construction queue. This covers resource costs and specific structure requirements to prevent construction halts.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Sanctuary Level Prerequisites" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--en--strategy--sanctuary--03--goals ===
---
title: "Building Ceiling Goals"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "en"
order: 3
---

Once you reach these levels, you have satisfied all prerequisite requirements for Sanctuary 30. You can deprioritize these buildings and reallocate your resources toward troops and tech.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--en--strategy--sanctuary--04--efficiency ===
---
title: "Efficiency & Spending"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "en"
order: 4
---

The transition from Level 25 to 30 represents the steepest climb in the game. To maintain momentum:

* **Construction Speed:** Ensure your "Building Speed" research is maxed out in the Laboratory. This provides a compounding bonus that saves weeks of time by Level 30.
* **Alignment:** Align your major building upgrades with the "Alliance Duel" event whenever possible to gain points for your efforts.
* **Titles:** Make sure to utilise Minister of Construction or Chief of Affairs before starting construction. These buffs can dramatically reduce construction times.

=== guide--de--strategy--sanctuary ===
---
layout: guides
title: "Sanktuarium-Guide"
subtitle: "Guide zum Aufleveln"
active_nav: guides
guide_id: "sanctuary"
lang: "de"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--de--strategy--sanctuary--01--strategy ===
---
title: "Fortschrittsstrategie"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "de"
order: 1
---

Das Sanktuarium schnell auf Level 30 zu bringen ist das wichtigste Ziel für einen langfristig starken Account. Wer aber ohne Plan loslegt, landet in „Engpässen“.

> #### ⚠️ Wichtige Info
> 
> **Starte nie ein Upgrade, ohne vorher die Voraussetzungen zu prüfen.** Sonst sparst du 2 Tage lang Ressourcen und merkst dann erst, dass du das Labor oder das Trainingsgelände nicht aufgelevelt hast.

Etwa ab Level 20 ändert sich das Vorgehen. Davor geht es einfach voran. Danach musst du die Liste der „erforderlichen Gebäude“ vorziehen, denn sie kosten dich dann die meiste Zeit.

=== pane--de--strategy--sanctuary--02--prereqs ===
---
title: "Tabelle der Level-Voraussetzungen"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "de"
order: 2
---

Plane mit der Tabelle unten deine Bauschlange. Sie zeigt die Ressourcenkosten und die nötigen Gebäude, damit dein Bau nicht ins Stocken gerät.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Voraussetzungen Sanktuarium-Level" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--de--strategy--sanctuary--03--goals ===
---
title: "Ziellevel für Gebäude"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "de"
order: 3
---

Wenn du diese Level erreicht hast, erfüllst du alle Voraussetzungen für Sanktuarium 30. Diese Gebäude sind dann nicht mehr vorrangig, und du kannst deine Ressourcen in Truppen und Technologie stecken.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--de--strategy--sanctuary--04--efficiency ===
---
title: "Effizienz & Ausgaben"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "de"
order: 4
---

Von Level 25 auf 30 ist der steilste Anstieg im Spiel. So bleibst du im Tempo:

* **Baugeschwindigkeit:** Bringe die Forschung „Baugeschwindigkeit“ im Labor auf das Maximum. Der Bonus summiert sich und spart dir bis Level 30 Wochen an Zeit.
* **Timing:** Lege deine großen Gebäude-Upgrades wenn möglich auf das Event „Allianz-Duell“, um dafür Punkte zu bekommen.
* **Titel:** Hole dir vor dem Bauen unbedingt den Titel Bauminister oder Chef der Angelegenheiten. Diese Buffs können die Bauzeit drastisch verkürzen.

=== guide--es--strategy--sanctuary ===
---
layout: guides
title: "Guía del Santuario"
subtitle: "Guía para subir de nivel"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--es--strategy--sanctuary--01--strategy ===
---
title: "Estrategia de Progresión"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "es"
order: 1
---

Llegar cuanto antes al Santuario Nivel 30 es el objetivo principal para que tu cuenta sea fuerte a largo plazo, pero apresurarse sin planificar causa «cuellos de botella».

> #### ⚠️ Info Prioritaria
> 
> **Nunca inicies una mejora sin comprobar primero tus requisitos.** No querrás ahorrar 2 días de recursos solo para darte cuenta de que olvidaste subir de nivel el Laboratorio o el Campo de Entrenamiento.

La progresión cambia hacia el Nivel 20. Antes, el avance es sencillo. Después, debes dar prioridad a la lista de «Edificios requeridos», ya que serán lo que más tiempo te lleve.

=== pane--es--strategy--sanctuary--02--prereqs ===
---
title: "Tabla de Requisitos de Nivel"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "es"
order: 2
---

Usa la tabla siguiente para planificar tu cola de construcción. Incluye el coste en recursos y los edificios necesarios, para que la construcción no se detenga.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Requisitos de nivel del Santuario" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--es--strategy--sanctuary--03--goals ===
---
title: "Objetivos de Nivel de Edificios"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "es"
order: 3
---

Cuando alcances estos niveles, cumplirás todos los requisitos para el Santuario 30. Entonces puedes dejar de dar prioridad a estos edificios y dedicar tus recursos a tropas y tecnología.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--es--strategy--sanctuary--04--efficiency ===
---
title: "Eficiencia y Gastos"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "es"
order: 4
---

La transición del Nivel 25 al 30 representa la escalada más empinada del juego. Para mantener el impulso:

* **Velocidad de Construcción:** Asegúrate de tener al máximo la investigación «Velocidad de Construcción» en el Laboratorio. Su bonificación se acumula y te ahorra semanas hasta el Nivel 30.
* **Coordinación:** Siempre que puedas, haz coincidir tus mejoras de edificios importantes con el evento «Duelo de Alianzas» para ganar puntos con ellas.
* **Títulos:** Asegúrate de tener el título de Ministro de Construcción o Jefe de Asuntos antes de empezar a construir. Estos buffs pueden reducir muchísimo el tiempo de construcción.

=== guide--fr--strategy--sanctuary ===
---
layout: guides
title: "Guide du Sanctuaire"
subtitle: "Guide pour monter de niveau"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--fr--strategy--sanctuary--01--strategy ===
---
title: "Stratégie de Progression"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "fr"
order: 1
---

Atteindre au plus vite le Sanctuaire Niveau 30 est l'objectif principal pour la force à long terme de votre compte, mais se précipiter sans planifier crée des « goulots d'étranglement ».

> #### ⚠️ Info Prioritaire
> 
> **Ne lancez jamais une amélioration sans vérifier d'abord les prérequis.** Vous ne voudriez pas économiser 2 jours de ressources pour découvrir ensuite que vous avez oublié d'améliorer le Laboratoire ou le Terrain d'Entraînement.

La progression change vers le Niveau 20. Avant, elle est simple. Après, vous devez donner la priorité à la liste des « Bâtiments requis », car ce sont eux qui vous prendront le plus de temps.

=== pane--fr--strategy--sanctuary--02--prereqs ===
---
title: "Tableau des Prérequis de Niveau"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "fr"
order: 2
---

Utilisez le tableau ci-dessous pour planifier votre file de construction. Il indique les coûts en ressources et les bâtiments requis, pour éviter les arrêts de construction.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Prérequis de niveau du Sanctuaire" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--fr--strategy--sanctuary--03--goals ===
---
title: "Objectifs de Niveau des Bâtiments"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "fr"
order: 3
---

Une fois ces niveaux atteints, vous remplissez tous les prérequis pour le Sanctuaire 30. Ces bâtiments ne sont alors plus prioritaires et vous pouvez consacrer vos ressources aux troupes et à la technologie.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--fr--strategy--sanctuary--04--efficiency ===
---
title: "Efficacité et Dépenses"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "fr"
order: 4
---

La transition du niveau 25 au 30 représente la montée la plus raide du jeu. Pour maintenir l'élan :

* **Vitesse de Construction :** Assurez-vous que la recherche « Vitesse de Construction » est au maximum dans le Laboratoire. Son bonus se cumule et vous fait gagner des semaines d'ici le Niveau 30.
* **Synchronisation :** Dès que possible, faites coïncider vos grandes améliorations de bâtiments avec l'événement « Duel d'Alliances » pour qu'elles vous rapportent des points.
* **Titres :** Obtenez le titre de Ministre de la Construction ou de Chef des Affaires avant de lancer une construction. Ces buffs peuvent réduire considérablement les temps de construction.

=== guide--it--strategy--sanctuary ===
---
layout: guides
title: "Guida al Santuario"
subtitle: "Guida per salire di livello"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--it--strategy--sanctuary--01--strategy ===
---
title: "Strategia di Progressione"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "it"
order: 1
---

Portare in fretta il Santuario al livello 30 è l'obiettivo principale per la forza a lungo termine dell'account, ma correre senza pianificare crea “colli di bottiglia”.

> #### ⚠️ Info Prioritaria
> 
> **Non iniziare mai un potenziamento senza aver prima controllato i prerequisiti.** Non vorrai mettere da parte 2 giorni di risorse per poi scoprire che hai dimenticato di potenziare il Laboratorio o il Campo di Addestramento.

La progressione cambia intorno al livello 20. Prima è semplice. Dopo, devi dare la precedenza all'elenco degli “Edifici richiesti”, perché saranno quelli a portarti via più tempo.

=== pane--it--strategy--sanctuary--02--prereqs ===
---
title: "Tabella dei Prerequisiti di Livello"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "it"
order: 2
---

Usa la tabella qui sotto per pianificare la coda di costruzione. Indica i costi in risorse e gli edifici richiesti, così la costruzione non si ferma.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Prerequisiti di livello del Santuario" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--it--strategy--sanctuary--03--goals ===
---
title: "Obiettivi di Livello Edifici"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "it"
order: 3
---

Raggiunti questi livelli, hai soddisfatto tutti i prerequisiti per il Santuario 30. Questi edifici non sono più prioritari e puoi destinare le risorse a truppe e tecnologia.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--it--strategy--sanctuary--04--efficiency ===
---
title: "Efficienza e Spesa"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "it"
order: 4
---

La transizione dal livello 25 al 30 rappresenta la scalata più ripida del gioco. Per mantenere lo slancio:

* **Velocità di Costruzione:** Assicurati che la ricerca “Velocità di Costruzione” sia al massimo nel Laboratorio. Il bonus si accumula e ti fa risparmiare settimane entro il livello 30.
* **Tempismo:** Quando possibile, fai coincidere i grandi potenziamenti degli edifici con l'evento “Duello tra Alleanze” per guadagnare punti.
* **Titoli:** Assicurati di avere il titolo di Ministro della Costruzione o Capo degli Affari prima di iniziare a costruire. Questi buff possono ridurre drasticamente i tempi.

=== guide--ru--strategy--sanctuary ===
---
layout: guides
title: "Гайд по Убежищу"
subtitle: "Гайд по повышению уровня"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--ru--strategy--sanctuary--01--strategy ===
---
title: "Стратегия прогресса"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "ru"
order: 1
---

Как можно быстрее довести Убежище до 30-го уровня — главная цель для долгосрочной силы аккаунта, но спешка без планирования создает «узкие места».

> #### ⚠️ Важная информация
> 
> **Никогда не начинайте улучшение, не проверив сначала предварительные требования.** Вы же не хотите потратить 2 дня на накопление ресурсов, чтобы потом понять, что забыли повысить уровень Лаборатории или Полигона.

Примерно на 20-м уровне все меняется. До него развиваться просто. После него в первую очередь стройте здания из списка «Требуемые здания»: именно они будут отнимать больше всего времени.

=== pane--ru--strategy--sanctuary--02--prereqs ===
---
title: "Таблица требований по уровням"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "ru"
order: 2
---

Планируйте очередь строительства по таблице ниже. В ней указаны затраты ресурсов и нужные здания, чтобы строительство не останавливалось.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Требования к уровню Убежища" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--ru--strategy--sanctuary--03--goals ===
---
title: "Целевые уровни зданий"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "ru"
order: 3
---

Достигнув этих уровней, вы выполните все требования для Убежища 30. После этого эти здания уже не в приоритете, и ресурсы можно направить на войска и технологии.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--ru--strategy--sanctuary--04--efficiency ===
---
title: "Эффективность и расходы"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "ru"
order: 4
---

Переход с 25-го на 30-й уровень — самый крутой подъем в игре. Чтобы сохранить темп:

* **Скорость строительства:** Доведите исследование «Скорость строительства» в Лаборатории до максимума. Бонус накапливается и к 30-му уровню экономит недели времени.
* **Совмещение:** По возможности приурочивайте крупные улучшения зданий к событию «Дуэль Альянсов», чтобы получать за них очки.
* **Титулы:** Перед началом строительства обязательно получите титул Министра строительства или Главы по делам. Эти баффы могут значительно сократить время строительства.

=== guide--tr--strategy--sanctuary ===
---
layout: guides
title: "Sığınak Rehberi"
subtitle: "Seviye Atlama Rehberi"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--tr--strategy--sanctuary--01--strategy ===
---
title: "İlerleme Stratejisi"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "tr"
order: 1
---

Sığınağı bir an önce 30. seviyeye çıkarmak, hesabınızın uzun vadeli gücü için birincil hedeftir; ancak plan yapmadan acele etmek “darboğazlara” yol açar.

> #### ⚠️ Öncelikli Bilgi
> 
> **Önkoşulları kontrol etmeden asla bir yükseltme başlatmayın.** 2 gün kaynak biriktirdikten sonra Laboratuvarı veya Eğitim Sahasını yükseltmeyi unuttuğunuzu fark etmek istemezsiniz.

İlerleme 20. seviye civarında değişir. Öncesinde ilerlemek kolaydır. Sonrasında “Gerekli Binalar” listesine öncelik vermelisiniz; çünkü en çok zamanınızı onlar alacak.

=== pane--tr--strategy--sanctuary--02--prereqs ===
---
title: "Seviye Önkoşulları Tablosu"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "tr"
order: 2
---

İnşaat sıranızı planlamak için aşağıdaki tabloyu kullanın. Tabloda kaynak maliyetleri ve gereken binalar yer alır; böylece inşaatınız durmaz.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Sığınak Seviyesi Önkoşulları" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--tr--strategy--sanctuary--03--goals ===
---
title: "Bina Hedef Seviyeleri"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "tr"
order: 3
---

Bu seviyelere ulaştığınızda Sığınak 30 için tüm önkoşulları karşılamış olursunuz. Artık bu binalara öncelik vermeyip kaynaklarınızı birliklere ve teknolojiye ayırabilirsiniz.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--tr--strategy--sanctuary--04--efficiency ===
---
title: "Verimlilik ve Harcama"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "tr"
order: 4
---

25. seviyeden 30'a geçiş, oyundaki en dik tırmanışı temsil eder. Hızı korumak için:

* **İnşaat Hızı:** Laboratuvardaki “İnşaat Hızı” araştırmasını en üst seviyeye çıkarın. Bu bonus birikir ve 30. seviyeye kadar size haftalar kazandırır.
* **Zamanlama:** Büyük bina yükseltmelerinizi mümkün olduğunca “İttifak Düellosu” etkinliğine denk getirin; böylece emeğiniz puan kazandırır.
* **Unvanlar:** İnşaata başlamadan önce mutlaka İnşaat Bakanı veya İşler Şefi unvanını alın. Bu takviyeler inşaat süresini büyük ölçüde kısaltabilir.

=== guide--uk--strategy--sanctuary ===
---
layout: guides
title: "Гайд по Сховищу"
subtitle: "Гайд з підвищення рівня"
active_nav: guides
guide_id: "sanctuary"
nav_links:
  - name_key: "sanctuary_strategy"
    url: "#strategy"
  - name_key: "sanctuary_chart"
    url: "#prereqs"
  - name_key: "sanctuary_goals"
    url: "#goals"
  - name_key: "sanctuary_efficiency"
    url: "#tips"
dialogs:
  - dialogs/guides/strategy/sanctuary.html
---

{% for pane in site.guide_panes %}
  {% if pane.path contains 'sanctuary/' and pane.lang == page.lang %}
    <section class="content-pane" id="{{ pane.nav_id }}">
      {{ pane.content }}
    </section>
  {% endif %}
{% endfor %}

=== pane--uk--strategy--sanctuary--01--strategy ===
---
title: "Стратегія прогресу"
nav_id: "strategy"
parent_guide: "sanctuary"
lang: "uk"
order: 1
---

Якнайшвидше довести Сховище до 30-го рівня — головна мета для довгострокової сили акаунта, але поспіх без планування створює «вузькі місця».

> #### ⚠️ Важлива інформація
> 
> **Ніколи не починайте покращення, не перевіривши спочатку попередні вимоги.** Ви ж не хочете витратити 2 дні на накопичення ресурсів, щоб потім зрозуміти, що забули підвищити рівень Лабораторії або Тренувального майданчика.

Приблизно на 20-му рівні все змінюється. До нього розвиватися просто. Після нього насамперед будуйте споруди зі списку «Необхідні будівлі»: саме вони забиратимуть найбільше часу.

=== pane--uk--strategy--sanctuary--02--prereqs ===
---
title: "Таблиця вимог за рівнями"
nav_id: "prereqs"
parent_guide: "sanctuary"
lang: "uk"
order: 2
---

Плануйте чергу будівництва за таблицею нижче. У ній указано витрати ресурсів і потрібні будівлі, щоб будівництво не зупинялося.

<img src="/images/guides/sanctuary-prereqs.jpg" alt="Вимоги до рівня Сховища" class="blueprint-img" onclick="document.getElementById('sanctuary-prereqsZoom').showModal()" style="cursor: pointer;">

=== pane--uk--strategy--sanctuary--03--goals ===
---
title: "Цілі рівня будівель"
nav_id: "goals"
parent_guide: "sanctuary"
lang: "uk"
order: 3
---

Досягнувши цих рівнів, ви виконаєте всі вимоги для Сховища 30. Після цього ці будівлі вже не в пріоритеті, і ресурси можна спрямувати на війська та технології.

{% include sanctuary_goals.html lang=page.lang %}

=== pane--uk--strategy--sanctuary--04--efficiency ===
---
title: "Ефективність та витрати"
nav_id: "tips"
parent_guide: "sanctuary"
lang: "uk"
order: 4
---

Перехід з 25-го на 30-й рівень — найкрутіший підйом у грі. Щоб зберегти темп:

* **Швидкість будівництва:** Доведіть дослідження «Швидкість будівництва» в Лабораторії до максимуму. Бонус накопичується й до 30-го рівня заощаджує тижні часу.
* **Поєднання:** За можливості приурочуйте великі покращення будівель до події «Дуель Альянсів», щоб отримувати за них очки.
* **Титули:** Перед початком будівництва обов'язково отримайте титул Міністра будівництва або Голови у справах. Ці бафи можуть значно скоротити час будівництва.
