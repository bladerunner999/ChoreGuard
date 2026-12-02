#!/usr/bin/env ruby
# Fixes NSExtensionPointIdentifier validation error by switching all three
# extension targets from GENERATE_INFOPLIST_FILE=YES to explicit Info.plist files.
#
# Run with:
#   LANG=en_US.UTF-8 /opt/homebrew/opt/ruby/bin/ruby fix_extension_infoplists.rb

require 'xcodeproj'

PROJECT_PATH = File.expand_path('ChoreGuard.xcodeproj', __dir__)
project = Xcodeproj::Project.open(PROJECT_PATH)

EXTENSIONS = [
  { name: 'ShieldActionExtension' },
  { name: 'ShieldConfigurationExtension' },
  { name: 'DeviceActivityMonitorExtension' },
]

EXTENSIONS.each do |ext|
  name = ext[:name]
  target = project.targets.find { |t| t.name == name }
  unless target
    puts "WARNING: target #{name} not found, skipping"
    next
  end

  puts "Fixing #{name}..."
  target.build_configurations.each do |config|
    s = config.build_settings
    # Switch to explicit Info.plist — remove auto-generation
    s.delete('GENERATE_INFOPLIST_FILE')
    s['GENERATE_INFOPLIST_FILE'] = 'NO'
    # Remove any INFOPLIST_KEY_ entries that don't work for nested dicts
    s.keys.select { |k| k.start_with?('INFOPLIST_KEY_NSExtension') }.each do |k|
      s.delete(k)
    end
    # Point to the real Info.plist we just created on disk
    s['INFOPLIST_FILE'] = "#{name}/Info.plist"
    # Exclude Info.plist from PBXFileSystemSynchronizedRootGroup auto-inclusion
    # so it doesn't get added to Copy Bundle Resources (which conflicts with
    # the ProcessInfoPlistFile step driven by INFOPLIST_FILE above)
    s['EXCLUDED_SOURCE_FILE_NAMES'] = 'Info.plist'
    puts "  [#{config.name}] GENERATE_INFOPLIST_FILE=NO, INFOPLIST_FILE=#{name}/Info.plist, EXCLUDED_SOURCE_FILE_NAMES=Info.plist"
  end

  # PBXFileSystemSynchronizedRootGroup auto-syncs files from disk —
  # the Info.plist we created on disk will be picked up automatically.
  puts "  (Info.plist on disk will be auto-included by PBXFileSystemSynchronizedRootGroup)"

  puts "  ✓ #{name} fixed"
end

project.save
puts "\n✅ Project saved. Ready to archive."
