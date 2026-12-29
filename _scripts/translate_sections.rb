# Translates the tools' text (_data/en/tools.yml, ui.yml, server.yml) into the site's other
# languages with Gemini, line by line, each line seen in its whole section (owner decisions,
# 2026-11-12 and 2026-12-27):
#
#   - The English file is the only one people edit. Each top-level key (e.g. `dashboard`)
#     is a section (aim for about 25–60 strings each).
#   - Only lines that are new, changed or missing are translated. Gemini is still shown the
#     whole section, in English and as it reads today in that language, so a line keeps its
#     context and matches its neighbours' wording; it just doesn't write them all out again.
#   - Every line is checked on its own: it must keep its {placeholders}. Good lines are saved
#     even if others in the same reply are bad; bad ones are asked for once more, then left for
#     the next push (the line keeps its current text, or shows in English if it has none).
#     Russian and Ukrainian add a `_few` form (2–4) beside each `_one`/`_other` pair; a
#     missing one is asked for like a bad line.
#   - _scripts/translation_state.json remembers a fingerprint of each English line ("lines")
#     and what each language still waits for ("pending").
#   - Text goes to Gemini and back as JSON (no YAML quoting pitfalls, e.g. French "Statut : …").
#   - Human fixes go in _data/translation_overrides.yml (lang → section → key); they are laid
#     over the translation every run, so they survive re-translations.
#
#   - When Gemini refuses or can't answer, Claude translates what is left of the run from the
#     same prompt (_scripts/claude_client.rb; owner, 2026-12-29). Without its key, those lines
#     wait for the next push. Either way _scripts/translation_log.json says what happened.
#
# Runs in CI on pushes to main/dev (see .github/workflows/workflow.yml), before the build.
#   GEMINI_API_KEY=... ruby _scripts/translate_sections.rb            translate what changed
#   ruby _scripts/translate_sections.rb --check                         list what would be sent

require 'yaml'
require 'json'
require 'digest'
require 'fileutils'

Encoding.default_external = Encoding::UTF_8
$stdout.sync = true
Dir.chdir(File.expand_path('..', __dir__))

FILES = %w[tools ui server].freeze # _data/en/<name>.yml files translated this way
# Sections left alone: in ui.yml, guide titles and their tab anchors come from the guides'
# own translations (_scripts/sync_ui_data.rb adds them at build time); Gemini mustn't replace them.
SKIP_SECTIONS = { 'ui' => %w[guides nav_anchors] }.freeze
# The game's page, Discord and sticker tools, and the Steward pages that speak of them
LANTERN_SECTIONS = /lantern|\Asticker_|\A(?:bot_commands|steward|image_review|key_maker|usage_card)\z/
LANGS = %w[de es fr ru tr uk it].freeze
LANG_NAMES = { 'de' => 'German', 'es' => 'Spanish', 'fr' => 'French', 'ru' => 'Russian',
               'tr' => 'Turkish', 'uk' => 'Ukrainian', 'it' => 'Italian' }.freeze
# How to address the reader, and button verbs (maintainer review, 2026-11-12).
ADDRESS = { 'de' => 'the informal "du"', 'es' => 'the informal "tú"', 'it' => 'the informal "tu"',
            'fr' => 'the polite "vous" usual in apps', 'ru' => 'the polite "вы" usual in apps',
            'uk' => 'the polite "ви" usual in apps', 'tr' => 'the polite "siz" usual in apps' }.freeze
VERBS = { 'tr' => 'the usual UI imperative (e.g. "Kopyala")' }.freeze
FEW_PLURAL = %w[ru uk].freeze # languages with a separate form for 2–4
STATE_FILE = '_scripts/translation_state.json'
OVERRIDES_FILE = '_data/translation_overrides.yml'
PACE = 6 # seconds between the starts of two Gemini calls (at most 10 a minute, for the free tier)
WORKERS = 3 # languages translated at the same time
# Lines asked for in one call (a call's length is what it writes, so long lists are split; a
# later call sees the lines the earlier ones translated).
BATCH_LINES = 60
BATCH_CHARS = 6000
CONTEXT_CHARS = 60_000 # of the sections shown with them
# The whole run's time (2026-11-23: a slow Gemini held a deploy for over an hour, each call
# waiting out timeouts and retries). Once it's used up no new call starts: what's left keeps
# its current text and is translated on a later push (it stays pending).
BUDGET = Integer(ENV.fetch('TRANSLATE_BUDGET_SECONDS', '900'))
STARTED = Process.clock_gettime(Process::CLOCK_MONOTONIC)
def over_budget?
  Process.clock_gettime(Process::CLOCK_MONOTONIC) - STARTED > BUDGET
end
CHECK_ONLY = ARGV.include?('--check')

def fingerprint(value)
  Digest::SHA256.hexdigest(JSON.generate(value))[0, 16]
end

def placeholders(text)
  text.to_s.scan(/\{[a-z_][a-z0-9_]*\}/i).sort
end

# Keys a language may add beside the English ones: `x_few` next to `x_one`/`x_other` (ru, uk).
def extra_plural_keys(en_hash, lang)
  return [] unless FEW_PLURAL.include?(lang)
  en_hash.keys.map(&:to_s).grep(/_other\z/).map { |k| k.sub(/_other\z/, '_few') }
end

# A section as { "key" or "group.key" => text }, and back again.
def flat(node, prefix = '')
  return {} unless node.is_a?(Hash)
  node.each_with_object({}) do |(k, v), out|
    v.is_a?(Hash) ? out.merge!(flat(v, "#{prefix}#{k}.")) : out["#{prefix}#{k}"] = v
  end
end

def nested(lines)
  lines.each_with_object({}) do |(path, text), out|
    *groups, key = path.split('.')
    groups.reduce(out) { |node, group| node[group] ||= {} }[key] = text
  end
end

# What's wrong with a translated line, for the log (nil when it can be used).
def line_problem(english, text)
  return 'is missing' unless text.is_a?(String) && !text.strip.empty?
  return nil if placeholders(text) == placeholders(english)

  list = ->(t) { placeholders(t).join(' ').then { |p| p.empty? ? 'no placeholders' : p } }
  "has #{list.call(text)}, not #{list.call(english)}"
end

# `x_few` for `x_other` where the language has that form and English has both `x_one` and `x_other`.
def few_key(path, english, lang)
  return nil unless FEW_PLURAL.include?(lang) && path.end_with?('_other')
  base = path.delete_suffix('_other')
  english.key?("#{base}_one") ? "#{base}_few" : nil
end

# The lines of a plural (`x_one` + `x_other`) are always translated together.
def with_plurals(paths, english)
  paths.flat_map do |path|
    base = path[/\A(.*)_(?:one|other)\z/, 1]
    pair = base ? ["#{base}_one", "#{base}_other"] : []
    pair.any? && pair.all? { |k| english.key?(k) } ? pair : [path]
  end.uniq
end

# The Lantern game's own words ("lantern_terms") go only with its sections: the rest of the site
# uses some of them for other things (the guides' caravans aren't the game's).
def glossary_for(lang, sections)
  lists = JSON.parse(File.read('_data/terminology.json')) rescue {}
  terms = lists['enforced_terms'] || {}
  terms = terms.merge(lists['lantern_terms'] || {}) if sections.any? { |s| s.match?(LANTERN_SECTIONS) }
  terms.filter_map { |en, by| "#{en} = #{by[lang]}" if by.is_a?(Hash) && by[lang] }.join('; ')
end

# The context as JSON with one line of text per row (indenting it all would double its size)
def context_text(context)
  rows = context.map do |section, lines|
    "#{section.to_json}: {\n" + lines.map { |key, texts| "#{key.to_json}: #{texts.to_json}" }.join(",\n") + "\n}"
  end
  "{\n#{rows.join(",\n")}\n}"
end

# `todo`: { "section.key" => English }; `context`: { section => { key => { "en" => …, lang => … } } }
def prompt_for(todo, context, lang, problems)
  plural = if FEW_PLURAL.include?(lang)
             "For every pair of keys ending in _one and _other, also add a key ending in _few " \
               "(the form for 2–4, e.g. \"3 строки\"); _other is then the form for 5 and more. " \
               "Add _few only where both the _one and the _other key exist (set_one and set_two, " \
               "for example, are two different names, not a plural)."
           else
             'Keys ending in _one and _other are the singular and plural of the same text.'
           end
  again = if problems.empty?
            ''
          else
            "\nYour last reply had mistakes in these lines; get them right this time:\n" +
              problems.map { |id, problem| "- #{id} #{problem}" }.join("\n") + "\n"
          end
  <<~PROMPT
    You translate the user interface text of a website for players of the mobile strategy
    game "Last Asylum" from English into #{LANG_NAMES[lang]}. The text is JSON.

    CONTEXT below holds the whole sections the lines belong to, in the order of the page:
    each line's English ("en") and its current #{LANG_NAMES[lang]} ("#{lang}"), if it has one.
    Read it to understand what each line is about, and use the same words for the same things
    as the lines around it. "old" is a translation of an earlier English wording: keep what
    still fits, and change what the new English changes.
    Translate ONLY the lines in TRANSLATE. Don't repeat the other lines.

    RULES:
    1. Keep every JSON key exactly as it is. Translate only the text values.
    2. Keep every {placeholder} (e.g. {name}, {n}) exactly as written, untranslated.
    3. Keep emoji, HTML tags and numbers as they are. Keep these untranslated: KvK, NAP,
       T10, R1, R2, R3, R4, R5, UTC-2, GT, Game Time, alliance tags in [brackets], Discord,
       and the names LA-S78, Last Asylum: Plague, 37Games and Last Asylum Tracker.
    4. #{plural}
    5. Address the reader with #{ADDRESS[lang]}. Buttons and short labels use
       #{VERBS[lang] || 'the infinitive, as apps usually do (e.g. French "Copier", Russian "Скопировать")'},
       and must stay short.
    6. Use these game terms: #{glossary_for(lang, todo.keys.map { |id| id.split('.').first })}
    7. Reply with one flat JSON object only: the keys of TRANSLATE, each with its translation.
    #{again}
    CONTEXT:
    #{context_text(context)}

    TRANSLATE:
    #{JSON.pretty_generate(todo)}
  PROMPT
end

# Spaces out the calls of all languages together (see PACE).
PACE_LOCK = Mutex.new
def wait_turn
  PACE_LOCK.synchronize do
    now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    start = [now, $next_call || now].max
    $next_call = start + PACE
    $calls = $calls.to_i + 1
    start - now
  end.then { |wait| sleep(wait) if wait.positive? }
end

def read_reply(reply)
  parsed = JSON.parse(reply.to_s.gsub(/^```[a-z]*\s*$/i, '').strip)
  raise JSON::ParserError, 'not a JSON object' unless parsed.is_a?(Hash)
  flat(parsed) # also when it came back grouped by section
end

# The translations for one call, from Gemini, or from Claude when Gemini has none:
# [{ "section.key" => text }, 'gemini' or 'claude'], or nil when neither answered.
def ask(todo, context, lang, problems)
  prompt = prompt_for(todo, context, lang, problems)
  reply = ask_gemini(prompt, lang)
  return [reply, 'gemini'] if reply

  reply = ask_claude(prompt, lang)
  reply && [reply, 'claude']
end

def ask_gemini(prompt, lang)
  return nil if $gemini_off

  wait_turn
  return nil if $gemini_off # refused another language meanwhile

  # Few retries: a busy Gemini mustn't hold up the deploy (fewer still with Claude to take over)
  read_reply(call_gemini_api(prompt, lang, max_retries: ClaudeClient.ready? ? 1 : 2, json: true,
                                           read_timeout: 120, wait_out_day: false))
rescue => e
  reason, detail = e.is_a?(GeminiError) ? [e.reason, e.detail] : ['unusable reply', e.class.name]
  puts "  ⚠️ #{lang}: no usable reply from Gemini (#{reason})"
  TranslationLog.gemini(reason, detail)
  # Refused: no other call of this run is tried when it can't help (the day's limit), or when
  # Claude takes over anyway. An unusable reply says nothing about the next one.
  $gemini_off = true if e.is_a?(GeminiError) && (reason == 'daily limit' || ClaudeClient.ready?)
  nil
end

def ask_claude(prompt, lang)
  return nil unless ClaudeClient.configured?

  read_reply(ClaudeClient.ask(prompt))
rescue => e
  reason = e.is_a?(ClaudeClient::Unavailable) ? e.message : "unusable reply (#{e.class.name})"
  puts "  ⚠️ #{lang}: no usable reply from Claude (#{reason})"
  TranslationLog.claude_failed(reason)
  nil
end

# One call's worth of lines at a time, whole plurals together. CONTEXT_CHARS only keeps a
# further section out of a call: a section past it on its own still gets full calls (it once
# got one call per line, which used up Gemini's free requests for the day; 2026-12-29).
def batches(ids, english)
  groups = ids.chunk_while { |(s1, a), (s2, b)| s1 == s2 && a.end_with?('_one') && b == a.sub(/_one\z/, '_other') }.to_a
  shown = ->(section) { english[section].sum { |k, v| k.length + (v.length * 2) + 30 } }
  out = []
  groups.each do |group|
    batch = (out.last || []) + group
    size = batch.sum { |section, key| english[section][key].length }
    sections = batch.map(&:first).uniq
    room = sections.size == 1 || sections.sum(&shown) <= CONTEXT_CHARS
    fits = batch.size <= BATCH_LINES && size <= BATCH_CHARS && room
    out.empty? || !fits ? out << group : out[-1] = batch
  end
  out
end

# Translates one language's waiting lines ({ section => [key…] }) into `current`
# ({ section => { key => text } }, changed in place). Returns what is still waiting.
def translate_language(lang, waiting, english, current)
  left = waiting.transform_values(&:dup)
  problems = {}
  asked_again = false
  loop do
    ids = left.flat_map { |section, keys| (english[section].keys & keys).map { |k| [section, k] } }
    ids.select! { |section, key| problems.key?("#{section}.#{key}") } if asked_again
    failed = false
    batches(ids, english).each do |batch|
      break if failed
      if over_budget?
        puts "  ⏱️ #{lang}: time's up for this run; the rest is left for the next push"
        return left
      end
      todo = batch.to_h { |section, key| ["#{section}.#{key}", english[section][key]] }
      context = batch.map(&:first).uniq.to_h do |section|
        lines = english[section].to_h do |key, text|
          mine = current[section][key]
          [key, { 'en' => text, (left[section].include?(key) ? 'old' : lang) => mine }.compact]
        end
        [section, lines]
      end
      reply, by = ask(todo, context, lang, asked_again ? problems.slice(*todo.keys) : {})
      # No answer: the lines stay as they are, for the next push
      next failed = true if reply.nil?

      batch.each do |section, key|
        id = "#{section}.#{key}"
        text = reply[id]
        problem = line_problem(english[section][key], text)
        if problem
          problems[id] = problem
          next
        end
        reworded = current[section][key] != text
        current[section][key] = text
        if (few = few_key(key, english[section], lang))
          form = reply["#{section}.#{few}"]
          if line_problem(text, form)
            # Asked for again, then on the next push. Until then the page uses `_other`,
            # never the form of an older wording
            current[section].delete(few) if reworded
            unless current[section][few]
              problems[id] = "needs its form for 2-4 too, as the key #{section}.#{few}"
              next
            end
          else
            current[section][few] = form
          end
        end
        problems.delete(id)
        left[section].delete(key)
        TranslationLog.claude_line(lang, section, key) if by == 'claude'
      end
    end
    break if failed || asked_again || problems.empty?
    asked_again = true
  end
  problems.each { |id, problem| puts "  ⚠️ #{lang}/#{id}: #{problem}; kept as it was" }
  left
end

# Human fixes (_data/translation_overrides.yml, lang → section → key…): laid over the
# translation, for keys that exist in English and keep the English {placeholders}.
def apply_overrides(data, english, fixes, where, lang)
  fixes.each do |key, value|
    here = "#{where}.#{key}"
    if value.is_a?(Hash) && english[key].is_a?(Hash)
      data[key] = data[key].is_a?(Hash) ? data[key] : {}
      apply_overrides(data[key], english[key], value, here, lang)
    elsif value.is_a?(String) && (english.key?(key) || extra_plural_keys(english, lang).include?(key))
      model = english[key] || english[key.sub(/_few\z/, '_other')]
      if model.is_a?(String) && placeholders(model) == placeholders(value)
        data[key] = value
      else
        puts "  ⚠️ override #{here}: its {placeholders} differ from the English; not used"
      end
    else
      puts "  ⚠️ override #{here}: no such English text; not used"
    end
  end
  data
end

def yaml_text(data, source)
  "# Translated automatically from #{source} by _scripts/translate_sections.rb.\n" \
    "# Don't edit: change the English file (a line is translated again when its English\n" \
    "# changes), or put a fix in #{OVERRIDES_FILE} (kept through re-translations).\n" +
    data.to_yaml(line_width: -1).sub(/\A---\s*\n/, '')
        .gsub(/\\U([0-9A-Fa-f]{8})/) { [Regexp.last_match(1).hex].pack('U') } # 🔄, not "\U0001F504"
end

saved = File.exist?(STATE_FILE) ? JSON.parse(File.read(STATE_FILE)) : {}
# Before 2026-12-27 the file held one fingerprint per section and language ("tools/de/lantern").
# Sections it calls up to date are taken as they are; the others are translated once more.
per_section = saved.key?('lines') ? {} : saved
seen_lines = saved['lines'] || {}
pending = saved['pending'] || {}

# Section names must be unique across the files: overrides go by section name.
seen = {}
FILES.each do |name|
  path = "_data/en/#{name}.yml"
  next unless File.exist?(path)
  (YAML.load_file(path) || {}).each_key do |section|
    abort "❌ Section '#{section}' is in both #{seen[section]}.yml and #{name}.yml; rename one." if seen[section]
    seen[section] = name
  end
end
overrides = (File.exist?(OVERRIDES_FILE) && YAML.load_file(OVERRIDES_FILE)) || {}
(overrides || {}).each do |lang, sections|
  (sections || {}).each_key do |section|
    puts "  ⚠️ override #{lang}.#{section}: no such section in the English files; not used" unless seen[section]
  end
end

unless CHECK_ONLY || ENV['GEMINI_API_KEY'].to_s != ''
  puts 'GEMINI_API_KEY is not set: nothing translated (this only runs in CI).'
  exit 0
end

read_yaml = ->(path) { (File.exist?(path) && YAML.load_file(path)) || {} }
sources = FILES.to_h { |name| [name, read_yaml.call("_data/en/#{name}.yml")] }.reject { |_, v| v.empty? }
files = LANGS.to_h { |lang| [lang, sources.keys.to_h { |name| [name, read_yaml.call("_data/#{lang}/#{name}.yml")] }] }

# Every line of the sections translated here, by section (their names are unique)
english = {}
file_of = {}
sources.each do |name, sections|
  sections.each do |section, value|
    next if SKIP_SECTIONS.fetch(name, []).include?(section)
    english[section] = flat(value)
    file_of[section] = name
  end
end
current = LANGS.to_h { |lang| [lang, english.keys.to_h { |s| [s, flat(files[lang][file_of[s]][s])] }] }

# What each language needs: lines whose English changed, whose translation is missing or lost a
# {placeholder} or its `_few` form, or that were left waiting last time. A new line that already has a good
# translation (written by hand) is kept.
now = english.transform_values { |lines| lines.transform_values { |text| fingerprint(text)[0, 8] } }
changed = now.to_h do |section, lines|
  before = seen_lines["#{file_of[section]}/#{section}"] || {}
  [section, lines.keys.select { |key| before[key] && before[key] != lines[key] }]
end
waiting = LANGS.to_h do |lang|
  sections = english.to_h do |section, lines|
    old = per_section["#{file_of[section]}/#{lang}/#{section}"]
    redo_all = old && old != fingerprint(sources[file_of[section]][section])
    keys = redo_all ? lines.keys : changed[section] | (pending["#{lang}/#{section}"] || [])
    keys |= lines.keys.select do |key|
      few = few_key(key, lines, lang)
      line_problem(lines[key], current[lang][section][key]) || (few && !current[lang][section][few])
    end
    [section, with_plurals(lines.keys & keys, lines)]
  end
  [lang, sections.reject { |_, keys| keys.empty? }]
end
waiting.each do |lang, sections|
  next if sections.empty?
  puts "#{lang}: #{sections.map { |section, keys| "#{section} (#{keys.size})" }.join(', ')} to translate"
end
if CHECK_ONLY
  puts 'Every line is up to date.' if waiting.values.all?(&:empty?)
  exit 0
end

require_relative 'gemini_client'
require_relative 'translation_log'
require_relative 'claude_client'
jobs = Queue.new
waiting.each { |lang, sections| jobs << lang unless sections.empty? }
jobs.close
left = {}
Array.new(WORKERS) do
  Thread.new do
    while (lang = jobs.pop)
      left[lang] = translate_language(lang, waiting[lang], english, current[lang])
    end
  end
end.each(&:join)

LANGS.each do |lang|
  sources.each do |name, source_sections|
    # English order; lines and sections removed from the English file go; human fixes on top.
    merged = source_sections.keys.each_with_object({}) do |section, out|
      unless english.key?(section)
        out[section] = files[lang][name][section] if files[lang][name].key?(section)
        next
      end
      mine = current[lang][section]
      lines = english[section].keys.flat_map { |key| [key, few_key(key, english[section], lang)] }.compact
      lines = lines.select { |key| mine[key].is_a?(String) }.to_h { |key| [key, mine[key]] }
      out[section] = nested(lines) unless lines.empty?
    end
    # Only this file's sections: the other files' fixes are applied with theirs
    fixes = (overrides[lang] || {}).select { |section, _| source_sections.key?(section) }
    apply_overrides(merged, source_sections, fixes, lang, lang)

    path = "_data/#{lang}/#{name}.yml"
    next if File.exist?(path) && merged == files[lang][name]
    FileUtils.mkdir_p(File.dirname(path))
    File.write(path, yaml_text(merged, "_data/en/#{name}.yml"))
    puts "  ✅ #{path}"
  end
end

state = {
  'lines' => now.to_h { |section, lines| ["#{file_of[section]}/#{section}", lines] }.sort.to_h,
  'pending' => left.flat_map { |lang, sections| sections.map { |s, keys| ["#{lang}/#{s}", keys] } }
                   .reject { |_, keys| keys.empty? }.sort.to_h
}
File.write(STATE_FILE, JSON.pretty_generate(state) + "\n")
sent = waiting.values.sum { |sections| sections.values.sum(&:size) }
missed = left.values.sum { |sections| sections.values.sum(&:size) }
puts sent.zero? ? 'Every line is up to date.' : "Done: #{sent - missed} of #{sent} line(s) in #{$calls.to_i} Gemini call(s)."
TranslationLog.save(left)
