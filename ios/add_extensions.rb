#!/usr/bin/env ruby
# Adds three app-extension targets back to the ChoreGuard Xcode project
# after expo prebuild --clean wiped them.
#
# Run with:
#   LANG=en_US.UTF-8 /opt/homebrew/opt/ruby/bin/ruby add_extensions.rb

require 'xcodeproj'

PROJECT_PATH = File.expand_path('ChoreGuard.xcodeproj', __dir__)
TEAM_ID = '53D2AZ29JU'
BUNDLE_PREFIX = 'com.choreguard.app'
DEPLOYMENT_TARGET = '16.0'

project = Xcodeproj::Project.open(PROJECT_PATH)
main_target = project.targets.find { |t| t.name == 'ChoreGuard' }
raise "Could not find ChoreGuard target" unless main_target

# ─── Helper: create an app-extension target ────────────────────────────────
def add_extension(project, main_target, name:, bundle_id:, swift_files:, entitlements:, frameworks:, team_id:, deployment_target:)
  puts "Adding target: #{name}"

  # Skip if already present
  if project.targets.find { |t| t.name == name }
    puts "  (already exists, skipping)"
    return
  end

  # Create target
  target = project.new_target(:app_extension, name, :ios, deployment_target)

  # Build settings — iterate over each configuration object
  target.build_configurations.each do |config|
    s = config.build_settings
    s['PRODUCT_BUNDLE_IDENTIFIER']      = bundle_id
    s['SWIFT_VERSION']                  = '5.0'
    s['TARGETED_DEVICE_FAMILY']         = '1'
    s['IPHONEOS_DEPLOYMENT_TARGET']     = deployment_target
    s['CODE_SIGN_STYLE']                = 'Manual'
    s['DEVELOPMENT_TEAM']               = team_id
    s['CODE_SIGN_IDENTITY']             = 'Apple Distribution'
    s['PROVISIONING_PROFILE_SPECIFIER'] = "#{name} Distribution"
    s['SKIP_INSTALL']                   = 'NO'
    s['CODE_SIGN_ENTITLEMENTS']         = "#{name}/#{entitlements}"
    s['INFOPLIST_FILE']                 = "#{name}/Info.plist"
  end

  # Group in project navigator
  ext_group = project.main_group.find_subpath(name, true)
  ext_group.set_source_tree('<group>')
  ext_group.set_path(name)

  # Add Swift source files
  swift_files.each do |f|
    file_ref = ext_group.new_file(f)
    target.add_file_references([file_ref])
  end

  # Add entitlements + Info.plist as project-only references (no compile phase)
  ext_group.new_file(entitlements)
  ext_group.new_file('Info.plist')

  # Add system frameworks
  frameworks.each do |fw|
    target.add_system_framework(fw)
  end

  # Embed extension in main app
  embed_phase = main_target.copy_files_build_phases.find { |p| p.name == 'Embed App Extensions' }
  unless embed_phase
    embed_phase = main_target.new_copy_files_build_phase('Embed App Extensions')
    embed_phase.dst_subfolder_spec = '13'  # PlugIns
  end

  # The product reference (the .appex built output)
  prod_ref = target.product_reference
  build_file = embed_phase.add_file_reference(prod_ref)
  build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

  puts "  ✓ #{name} added"
  target
end

# ─── ShieldActionExtension ─────────────────────────────────────────────────
add_extension(
  project, main_target,
  name:              'ShieldActionExtension',
  bundle_id:         "#{BUNDLE_PREFIX}.ShieldActionExtension",
  swift_files:       ['ShieldActionExtension.swift'],
  entitlements:      'ShieldActionExtension.entitlements',
  frameworks:        ['ManagedSettings', 'UserNotifications'],
  team_id:           TEAM_ID,
  deployment_target: DEPLOYMENT_TARGET
)

# ─── ShieldConfigurationExtension ──────────────────────────────────────────
add_extension(
  project, main_target,
  name:              'ShieldConfigurationExtension',
  bundle_id:         "#{BUNDLE_PREFIX}.ShieldConfigurationExtension",
  swift_files:       ['ShieldConfigurationExtension.swift'],
  entitlements:      'ShieldConfigurationExtension.entitlements',
  frameworks:        ['ManagedSettings', 'ManagedSettingsUI'],
  team_id:           TEAM_ID,
  deployment_target: DEPLOYMENT_TARGET
)

# ─── DeviceActivityMonitorExtension ────────────────────────────────────────
add_extension(
  project, main_target,
  name:              'DeviceActivityMonitorExtension',
  bundle_id:         "#{BUNDLE_PREFIX}.DeviceActivityMonitorExtension",
  swift_files:       ['DeviceActivityMonitorExtension.swift'],
  entitlements:      'DeviceActivityMonitorExtension.entitlements',
  frameworks:        ['DeviceActivity', 'ManagedSettings'],
  team_id:           TEAM_ID,
  deployment_target: DEPLOYMENT_TARGET
)

# ─── Add BackgroundShieldHandler + FirebaseInitializer to main target ──────
puts "\nAdding BackgroundShieldHandler.swift + FirebaseInitializer.m to ChoreGuard target"
choreguard_group = project.main_group.find_subpath('ChoreGuard', false)
if choreguard_group
  [
    'BackgroundShieldHandler.swift',
    'FirebaseInitializer.m'
  ].each do |filename|
    existing = choreguard_group.files.find { |f| f.path == filename }
    unless existing
      ref = choreguard_group.new_file(filename)
      main_target.add_file_references([ref])
      puts "  ✓ #{filename} added to ChoreGuard target"
    else
      puts "  (#{filename} already in project)"
    end
  end
else
  puts "  WARNING: could not find ChoreGuard group"
end

project.save
puts "\n✅ Project saved. Open Xcode to verify the three extension targets appear."
