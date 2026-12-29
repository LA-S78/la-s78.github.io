# _scripts/translation_log.json: a record of every run in which Gemini refused or failed, Claude
# translated in its place, or lines were left waiting (owner, 2026-12-29), so it can be looked
# up later and Claude's lines can be checked. A run without any of these adds nothing.
# Written by _scripts/translate_sections.rb, saved with the translations by the workflow.
#
# An entry: { at, branch, commit, run (its page on GitHub),
#   gemini:  { "daily limit (429 …)": times },     why Gemini gave no answer
#   claude:  { calls, cost_usd, lines: { lang: { section: [key…] } } },
#   claude_failed: { "reason": times },
#   waiting: { lang: number of lines still to translate } }

require 'json'
require 'time'

module TranslationLog
  FILE = File.expand_path('translation_log.json', __dir__)
  KEEP = 150 # entries
  LOCK = Mutex.new # languages are translated in threads
  @gemini = Hash.new(0)
  @claude_failed = Hash.new(0)
  @lines = {}
  @calls = 0
  @cost = 0.0

  module_function

  def entries
    @entries ||= (File.exist?(FILE) && JSON.parse(File.read(FILE))) || []
  end

  def gemini(reason, detail)
    LOCK.synchronize { @gemini[detail ? "#{reason} (#{detail})" : reason] += 1 }
  end

  def claude_failed(reason)
    LOCK.synchronize { @claude_failed[reason] += 1 }
  end

  def claude_call(cost)
    LOCK.synchronize do
      @calls += 1
      @cost += cost
    end
  end

  def claude_line(lang, section, key)
    LOCK.synchronize { ((@lines[lang] ||= {})[section] ||= []) << key }
  end

  # What Claude has cost this calendar month (UTC), this run included, in dollars.
  def month_cost(now = Time.now.utc)
    month = now.strftime('%Y-%m')
    LOCK.synchronize do
      entries.select { |e| e['at'].to_s.start_with?(month) }.sum { |e| e.dig('claude', 'cost_usd').to_f } + @cost
    end
  end

  # `left`: { lang => { section => [key…] } } still waiting after the run.
  def save(left)
    waiting = left.transform_values { |sections| sections.values.sum(&:size) }.select { |_, n| n.positive? }
    return if @gemini.empty? && @calls.zero? && @claude_failed.empty? && waiting.empty?

    entry = { 'at' => Time.now.utc.iso8601, 'branch' => ENV['GITHUB_REF_NAME'],
              'commit' => `git rev-parse --short HEAD 2>/dev/null`.strip, 'run' => run_page }
    entry['gemini'] = @gemini unless @gemini.empty?
    entry['claude'] = { 'calls' => @calls, 'cost_usd' => @cost.round(4), 'lines' => @lines.sort.to_h } if @calls.positive?
    entry['claude_failed'] = @claude_failed unless @claude_failed.empty?
    entry['waiting'] = waiting.sort.to_h unless waiting.empty?
    File.write(FILE, JSON.pretty_generate((entries + [entry.compact]).last(KEEP)) + "\n")
    report(waiting)
  end

  def run_page
    id = ENV['GITHUB_RUN_ID']
    id && "#{ENV['GITHUB_SERVER_URL']}/#{ENV['GITHUB_REPOSITORY']}/actions/runs/#{id}"
  end

  # The same in a line, on the run's page on GitHub.
  def report(waiting)
    by_claude = @lines.values.sum { |sections| sections.values.sum(&:size) }
    text = []
    text << "Gemini gave no answer: #{@gemini.keys.join('; ')}." unless @gemini.empty?
    text << "Claude translated #{by_claude} line(s) for about $#{format('%.2f', @cost)}." if @calls.positive?
    text << "Claude gave no answer: #{@claude_failed.keys.join('; ')}." unless @claude_failed.empty?
    text << "#{waiting.values.sum} line(s) wait for the next push." unless waiting.empty?
    puts "::warning title=Translations::#{text.join(' ')}"
  end
end
