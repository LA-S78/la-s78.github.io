# Claude, the translator's backup when Gemini refuses or can't answer (owner, 2026-12-29; see
# _scripts/translate_sections.rb). Needs ANTHROPIC_API_KEY, a GitHub Actions secret the owner
# adds; without it everything works as before, with Gemini alone.
#
# Spending: what each call cost is noted in _scripts/translation_log.json, and once a month's
# calls come to CLAUDE_TRANSLATE_MONTHLY_USD (default 10) Claude rests until the next month.
# The spend limit in the Claude Console is the hard stop behind it.

require_relative 'translation_log'

module ClaudeClient
  MODEL = 'claude-sonnet-5-6'
  PRICE = { input: 2.0, output: 10.0 }.freeze # dollars per million tokens
  MONTHLY_USD = Float(ENV.fetch('CLAUDE_TRANSLATE_MONTHLY_USD', '10'))

  # No answer. Its message is short and goes in the log: never the prompt, a reply or the key.
  class Unavailable < StandardError; end

  module_function

  def configured?
    ENV['ANTHROPIC_API_KEY'].to_s != ''
  end

  # Can take over from Gemini: it has its key and money left this month.
  def ready?
    configured? && TranslationLog.month_cost < MONTHLY_USD
  end

  LOCK = Mutex.new
  def client
    LOCK.synchronize do
      require 'anthropic'
      @client ||= Anthropic::Client.new(api_key: ENV['ANTHROPIC_API_KEY'], timeout: 180, max_retries: 2)
    end
  end

  # The reply's text, or Unavailable.
  def ask(prompt)
    raise Unavailable, "monthly limit of $#{MONTHLY_USD} reached" unless ready?

    request(client, prompt)
  end

  def request(client, prompt)
    message = client.messages.create(
      model: MODEL,
      max_tokens: 16_000, # up to 60 lines, and the thinking before them
      output_config: { effort: 'medium' },
      messages: [{ role: 'user', content: prompt }]
    )
    usage = message.usage
    TranslationLog.claude_call(((usage.input_tokens * PRICE[:input]) + (usage.output_tokens * PRICE[:output])) / 1_000_000)
    raise Unavailable, "stopped early: #{message.stop_reason}" unless message.stop_reason.to_s == 'end_turn'

    message.content.select { |block| block.type == :text }.map(&:text).join
  rescue Anthropic::Errors::APIStatusError => e
    raise Unavailable, "#{e.status} #{e.type}".strip
  rescue Anthropic::Errors::APIConnectionError => e
    raise Unavailable, e.class.name.split('::').last
  end
end
