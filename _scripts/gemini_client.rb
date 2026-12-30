# Calls Gemini (the model that translates the site) and returns the reply text.
# Shared by _scripts/generate_master.rb (guides and data drafts) and
# _scripts/translate_sections.rb (the tools' text). Needs GEMINI_API_KEY (set in CI only).

require 'net/http'
require 'uri'
require 'json'

GEMINI_MODEL = 'gemini-3.1-flash-lite'

# Gemini gave no answer. `reason`: 'daily limit', 'minute limit', 'too busy', 'too slow' or
# 'error'; `detail`: Google's own code for it (never the reply's text), for the log.
class GeminiError < StandardError
  attr_reader :reason, :detail

  def initialize(message, reason, detail = nil)
    super(message)
    @reason = reason
    @detail = detail
  end
end

# Google's reply to a refused request: which limit was reached, or that the model is busy.
def gemini_refusal(response)
  error = (JSON.parse(response.body)['error'] rescue nil) || {}
  quota = Array(error['details']).flat_map { |d| Array(d['violations']) }.filter_map { |v| v['quotaId'] }
  reason = if response.code != '429' then 'too busy'
           elsif quota.any? { |id| id.include?('PerDay') } then 'daily limit'
           elsif quota.any? { |id| id.include?('PerMinute') } then 'minute limit'
           else 'limit reached'
           end
  detail = [response.code, error['status'], *quota].compact.join(' ')[0, 200]
  GeminiError.new("Gemini refused: #{reason} (#{detail}).", reason, detail)
end

# wait_out_day: false gives up at once when the day's requests are used up (no wait helps).
# json: true asks for a JSON reply (no YAML quoting pitfalls such as French "Statut : Ouvert").
def call_gemini_api(prompt, _lang = nil, max_retries: 8, json: false, read_timeout: 300, wait_out_day: true)
  uri = URI("https://generativelanguage.googleapis.com/v1beta/models/#{GEMINI_MODEL}:generateContent?key=#{ENV['GEMINI_API_KEY']}")
  header = { 'Content-Type': 'application/json' }
  body = { contents: [{ parts: [{ text: prompt }] }] }
  body[:generationConfig] = { responseMimeType: 'application/json' } if json

  attempt = 0

  begin
    attempt += 1
    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = true
    http.open_timeout = 30
    http.read_timeout = read_timeout

    request = Net::HTTP::Post.new(uri.request_uri, header)
    request.body = body.to_json

    response = http.request(request)

    if response.code == '200'
      data = JSON.parse(response.body)
      return data.dig('candidates', 0, 'content', 'parts', 0, 'text')
    elsif %w[429 503 500].include?(response.code)
      raise gemini_refusal(response)
    else
      raise GeminiError.new("API Error (#{response.code}): #{response.body}", 'error', response.code)
    end
  rescue => e
    raise if !wait_out_day && e.is_a?(GeminiError) && e.reason == 'daily limit'

    if attempt <= max_retries
      wait_time = (2**(attempt - 1)) * 30
      puts "⚠️ #{e.message} Retrying in #{wait_time}s... (Attempt #{attempt}/#{max_retries})"
      sleep(wait_time)
      retry
    else
      slow = e.is_a?(Net::ReadTimeout) || e.is_a?(Net::OpenTimeout)
      reason, detail = e.is_a?(GeminiError) ? [e.reason, e.detail] : [slow ? 'too slow' : 'error', e.class.name]
      raise GeminiError.new("Failed after #{attempt} attempts: #{reason}.", reason, detail)
    end
  end
end
