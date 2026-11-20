# frozen_string_literal: true

require 'json'
require 'net/http'
require 'uri'
require 'fileutils'
require 'tmpdir'

module LamnaImport
  EXTENSION_VERSION = '1.3.0'

  CONFIG_PATH = File.join(__dir__, 'config.json')

  def self.config
    return @config if @config

    defaults = { 'base_url' => '', 'design_id' => '', 'version_id' => '', 'token' => '' }
    @config =
      if File.exist?(CONFIG_PATH)
        defaults.merge(JSON.parse(File.read(CONFIG_PATH)))
      else
        defaults
      end
  rescue StandardError
    @config = defaults
  end

  def self.save_config(hash)
    @config = config.merge(hash)
    File.write(CONFIG_PATH, JSON.pretty_generate(@config))
  end

  def self.prompt_settings
    prompts = ['API base URL', 'Design ID', 'Version ID (optional)', 'Bearer token']
    defaults = [config['base_url'], config['design_id'], config['version_id'], config['token']]
    input = UI.inputbox(prompts, defaults, "Lamna Import v#{EXTENSION_VERSION} — Settings")
    return unless input

    save_config(
      'base_url' => input[0].to_s.strip,
      'design_id' => input[1].to_s.strip,
      'version_id' => input[2].to_s.strip,
      'token' => input[3].to_s.strip
    )
    UI.messagebox('Settings saved.')
  end

  def self.api_get(path)
    base = config['base_url'].to_s.sub(%r{/\z}, '')
    token = config['token'].to_s.strip
    raise 'Set API base URL and Bearer token in Settings first.' if base.empty? || token.empty?

    uri = URI("#{base}#{path}")
    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = uri.scheme == 'https'
    req = Net::HTTP::Get.new(uri)
    req['Authorization'] = "Bearer #{token}"
    req['Accept'] = 'application/json'
    res = http.request(req)
    raise "HTTP #{res.code}: #{res.message}" unless res.is_a?(Net::HTTPSuccess)

    JSON.parse(res.body)
  end

  def self.pick_version
    design_id = config['design_id'].to_s.strip
    raise 'Set Design ID in Settings first.' if design_id.empty?

    data = api_get("/api/v1/designs/#{design_id}/versions")
    items = data['items'] || []
    if items.empty?
      UI.messagebox('No saved versions found — export will use the latest revision.')
      save_config('version_id' => '')
      return
    end

    lines = items.each_with_index.map do |v, i|
      rev = v['revision'] || v['revisionNumber'] || v['number'] || '?'
      at = v['createdAt'] || v['date'] || ''
      label = v['versionLabel'] || v['message'] || ''
      "#{i + 1}. Rev #{rev} — #{v['id']} (#{at})#{label.empty? ? '' : " — #{label}"}"
    end
    prompt = "Pinned version (blank = latest):\n\n#{lines.join("\n")}\n\nEnter line # or leave blank:"
    input = UI.inputbox(['Line #'], [''], prompt)
    return unless input

    pick = input[0].to_s.strip
    if pick.empty?
      save_config('version_id' => '')
      UI.messagebox('Pinned to latest saved revision.')
      return
    end

    idx = pick.to_i - 1
    raise 'Invalid line number.' if idx.negative? || idx >= items.length

    vid = items[idx]['id'].to_s
    save_config('version_id' => vid)
    UI.messagebox("Pinned to version #{vid}")
  rescue StandardError => e
    UI.messagebox("Could not list versions: #{e.message}")
  end

  def self.ifc_url
    base = config['base_url'].to_s.sub(%r{/\z}, '')
    design_id = config['design_id'].to_s.strip
    version_id = config['version_id'].to_s.strip
    raise 'Set API base URL and Design ID in Settings first.' if base.empty? || design_id.empty?

    path =
      if version_id.empty?
        "/api/v1/designs/#{design_id}/export.ifc"
      else
        "/api/v1/designs/#{design_id}/versions/#{version_id}/export.ifc"
      end
    URI("#{base}#{path}")
  end

  def self.valid_ifc_content_type?(ctype)
    return true if ctype.nil? || ctype.empty?

    down = ctype.downcase
    down.include?('octet-stream') ||
      down.include?('step') ||
      down.include?('ifc') ||
      down.include?('application/x-step')
  end

  def self.ifc_cache_paths
    rev = config['version_id'].to_s.strip
    rev_tag = rev.empty? ? 'latest' : rev
    dir = File.join(Dir.tmpdir, 'lamna-skp-cache')
    FileUtils.mkdir_p(dir)
    base = File.join(dir, "lamna-#{config['design_id']}-#{rev_tag}")
    { ifc: "#{base}.ifc", etag: "#{base}.etag" }
  end

  def self.download_ifc
    uri = ifc_url
    token = config['token'].to_s.strip
    raise 'Set Bearer token in Settings first.' if token.empty?

    cache = ifc_cache_paths
    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = uri.scheme == 'https'
    req = Net::HTTP::Get.new(uri)
    req['Authorization'] = "Bearer #{token}"
    req['Accept'] = 'application/octet-stream, application/x-step, model/ifc'
    if File.exist?(cache[:etag]) && File.exist?(cache[:ifc])
      req['If-None-Match'] = File.read(cache[:etag]).strip
    end

    res = http.request(req)
    if res.is_a?(Net::HTTPNotModified) && File.exist?(cache[:ifc])
      return cache[:ifc]
    end
    raise "HTTP #{res.code}: #{res.message}" unless res.is_a?(Net::HTTPSuccess)

    ctype = res['Content-Type']
    unless valid_ifc_content_type?(ctype)
      raise "Unexpected Content-Type #{ctype.inspect} — expected IFC/STEP binary"
    end

    if res.body.bytesize < 64
      raise 'Response too small to be a valid IFC file'
    end

    File.binwrite(cache[:ifc], res.body)
    etag = res['ETag'].to_s.strip
    File.write(cache[:etag], etag) unless etag.empty?
    cache[:ifc]
  end

  def self.import_design
    design_id = config['design_id'].to_s.strip
    version_id = config['version_id'].to_s.strip
    msg = "Import IFC for design #{design_id}"
    msg += " (version #{version_id})" unless version_id.empty?
    msg += "?\n\nExtension v#{EXTENSION_VERSION} — one-way Lamna → SketchUp."
    return unless UI.messagebox(msg, MB_YESNO) == IDYES

    path = download_ifc
    model = Sketchup.active_model
    model.start_operation('Lamna IFC Import', true)
    ok = model.import(path)
    model.commit_operation if ok
    UI.messagebox(ok ? "Imported #{File.basename(path)}" : 'IFC import failed — check Ruby Console.')
  rescue StandardError => e
    UI.messagebox("Lamna import error: #{e.message}")
  end

  unless file_loaded?(__FILE__)
    menu = UI.menu('Extensions').add_submenu("Lamna Import v#{EXTENSION_VERSION}")
    menu.add_item('Import design IFC…') { import_design }
    menu.add_item('Pin version…') { pick_version }
    menu.add_item('Settings…') { prompt_settings }
    file_loaded(__FILE__)
  end
end
