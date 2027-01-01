require 'digest'
require 'json'

# Puts the app shell's file list into the root sw.js (`const precacheList = [...]`): each
# file with a short fingerprint of its contents, so the service worker re-downloads only
# changed files on an update. (Named workbox_precache.rb until the site's own service
# worker replaced Workbox, November 2026.)
#
# Only the lightweight app shell is precached (HTML pages, stylesheets, scripts,
# manifest and small images). Large media is left to the runtime CacheFirst image
# route in sw.js, so a first visit no longer downloads the entire deploy.
module PrecacheList
  EXTENSIONS = '{html,css,js,png,jpg,jpeg,svg,webp,webmanifest}'

  # Any single file above this size is never precached (e.g. multi-MB PNGs).
  MAX_FILE_BYTES = 512 * 1024

  # Paths (relative to the site root) that must never be precached.
  EXCLUDED_PREFIXES = [
    '/api/',                 # Vercel serverless sources, not static assets
    '/js/mermaid.min.js',    # 3.3 MB, only used by the internal test page
    '/js/discord-sdk.js',    # Discord's SDK: only the Discord Activity uses it, which keeps no offline copy
    '/js/ably.js',           # Ably (live updates): only loaded with a planning board or the Lantern open
    '/js/activity.js',       # the Discord Activity's menu (as above)
    '/js/activity-frame.js', # the Activity's link to Discord (as above)
    '/js/lantern-small.js', # the Lantern in Discord's small window (as above)
    '/images/compendium-desk.webp', # only on /reset, which empties the saved copy anyway
    '/images/chart-bg-',     # the architecture page's chart backgrounds (internal page)
    '/images/screenshot-',   # only the browser's "Install app" screen uses them (site.webmanifest)
    '/images/events/',       # the calendar's event pictures: downloaded when the calendar shows them
    '/images/seasonal/',     # season art (_css/style/99-seasonal.css): only downloaded while its season runs
    '/images/lantern/',      # Keep the Lantern Lit (WLO's game): the beacon and stickers, downloaded when shown
    '/images/support/',      # the tip jar's painted lantern (support.html): downloaded when shown
    '/reset.html'            # must always come from the network (it clears the saved copy)
  ].freeze

  # The multilingual build copies sw.js into each language folder; only /sw.js is used.
  EXCLUDED_PATTERNS = [
    %r{\A/[a-z]{2}/sw\.js\z},
    # The Steward image review page (every language's copy): it only works online anyway.
    %r{\A(?:/[a-z]{2})?/review-image\.html\z},
    # Connecting the Android widgets app (every language's copy): it only works online
    %r{\A(?:/[a-z]{2})?/widgets\.html\z},
    # The Discord Activity's menu (every language's copy): only opened inside Discord
    %r{\A(?:/[a-z]{2})?/activity\.html\z},
    # Steward Tools (2026-12-20, 1.2 MB in 8 languages): Stewards only, and everything on it is
    # live data behind a sign-in, so a saved copy can't be used offline
    %r{\A(?:/[a-z]{2})?/steward\.html\z}
  ].freeze

  def self.run(dest_path)
    puts "Scanning #{File.expand_path(dest_path)} for precache candidates..."

    files = Dir.glob(File.join(dest_path, '**', "*.#{EXTENSIONS}"))
    # Each language's site search index (search_index.rb); other .json files (Vercel and
    # npm settings) are not part of the app
    files += Dir.glob(File.join(dest_path, '*', 'search-index.json'))
    if files.empty?
      puts "WARNING: No files found to cache! Check your _site path."
      return
    end

    sw_path = File.join(dest_path, 'sw.js')
    skipped_large = []

    precache_list = files.sort.filter_map do |file|
      next if file == sw_path

      url = file.sub(/^#{Regexp.escape(dest_path)}/, '')
      url = "/#{url}" unless url.start_with?('/')
      next if EXCLUDED_PREFIXES.any? { |prefix| url.start_with?(prefix) }
      next if EXCLUDED_PATTERNS.any? { |pattern| url.match?(pattern) }

      # Stylesheets are kept whatever their size (2026-12-23: /css/style.css was over the
      # limit, so an offline page had no styles unless the browser's own cache had them)
      if File.size(file) > MAX_FILE_BYTES && !url.end_with?('.css')
        skipped_large << url
        next
      end

      { 'url' => url, 'revision' => Digest::MD5.file(file).hexdigest[0, 10] }
    end

    total_bytes = precache_list.sum { |e| File.size(File.join(dest_path, e['url'])) }
    puts "Precaching #{precache_list.length} files (#{(total_bytes / 1024.0 / 1024.0).round(2)} MB)."
    puts "Skipped #{skipped_large.length} files over #{MAX_FILE_BYTES / 1024} KB: #{skipped_large.join(', ')}" unless skipped_large.empty?

    unless File.exist?(sw_path)
      puts "ERROR: Could not find #{sw_path} to inject into."
      return
    end

    sw_content = File.read(sw_path)
    File.write(sw_path, "const precacheList = #{precache_list.to_json};\n\n" + sw_content)
    puts "Successfully injected #{precache_list.length} files into root sw.js!"
  end
end
