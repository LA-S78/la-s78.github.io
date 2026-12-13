# frozen_string_literal: true

# Gives every script and stylesheet address a fingerprint of the file's contents
# (/js/main.js?v=1a2b3c4d), so no cache anywhere (a browser's, Discord's app, Discord's
# proxy in front of the Activity) can hand a page an old copy of a file that changed: a
# changed file has a new address. Run by _scripts/build.rb after the pages, scripts and
# styles are in _site, and before the search index and the precache list. (Owner,
# 2026-12-08, after the Activity kept showing a version from before a fix.)
#
#   - every page's <script src> and <link href> pointing at /js/ or /css/ get ?v=<hash>;
#   - every page gets an import map with the same addresses, so scripts that load other
#     scripts (import ... from './x.js', import('/js/x.js')) get them too; it carries
#     data-turbo-track="reload", so a Turbo visit to a page from a newer version loads it
#     in full rather than mixing old and new scripts;
#   - every page gets <meta name="page-version">, a fingerprint of the page itself, and
#     /version.json lists each page's current one. Inside the Activity, js/main.js compares
#     the two and reloads an old copy once (see there).
#
# Fingerprints come from the contents, not the build time, so a page only changes when it or
# a file it uses changes, and the offline copy (sw.js) re-downloads only those pages.

require 'digest'
require 'json'

module AssetStamp
  ASSET_REF = %r{\b(src|href)="(/(?:js|css)/[^"?#]+\.(?:js|css))"}.freeze

  def self.hash_of(text)
    Digest::MD5.hexdigest(text)[0, 8]
  end

  def self.run(site)
    hashes = {}
    Dir[File.join(site, '{js,css}', '**', '*.{js,css}')].each do |file|
      hashes["/#{file.delete_prefix("#{site}/")}"] = hash_of(File.binread(file))
    end
    stamped = ->(url) { hashes[url] ? "#{url}?v=#{hashes[url]}" : url }

    imports = hashes.keys.select { |u| u.end_with?('.js') }.sort.to_h { |u| [u, stamped.call(u)] }
    import_map = %(<script type="importmap" data-turbo-track="reload">#{JSON.generate({ imports: imports })}</script>)

    pages = {}
    Dir[File.join(site, '**', '*.html')].each do |file|
      html = File.read(file, encoding: 'UTF-8')
      next unless html.include?('<head>')

      html = html.gsub(ASSET_REF) { %(#{Regexp.last_match(1)}="#{stamped.call(Regexp.last_match(2))}") }
      # After <meta charset>, which browsers look for in a page's first 1,024 bytes
      anchor = html[/<meta charset="[^"]*">/] || '<head>'
      html = html.sub(anchor, "#{anchor}\n  #{import_map}")
      version = hash_of(html)
      html = html.sub(anchor, %(#{anchor}\n  <meta name="page-version" content="#{version}">))
      File.write(file, html)
      pages["/#{file.delete_prefix("#{site}/")}"] = version
    end

    File.write(File.join(site, 'version.json'), JSON.generate({ pages: pages.sort.to_h }))
    puts "Fingerprinted #{hashes.size} scripts and stylesheets in #{pages.size} pages (version.json)."
  end
end
