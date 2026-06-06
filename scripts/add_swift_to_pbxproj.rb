#!/usr/bin/env ruby
# frozen_string_literal: true
#
# Bundled with `react-native-cross-shortcuts`.
# Idempotently registers a Swift file inside an Xcode project's target.
#
# Args (all required):
#   --project   <path-to-.xcodeproj>
#   --target    <target name>
#   --group     <group name (usually = target name)>
#   --file      <project-relative path of swift file (e.g. App/Foo.swift)>

require 'xcodeproj'
require 'optparse'

opts = {}
OptionParser.new do |o|
  o.on('--project PATH') { |v| opts[:project] = v }
  o.on('--target NAME') { |v| opts[:target] = v }
  o.on('--group NAME') { |v| opts[:group] = v }
  o.on('--file PATH') { |v| opts[:file] = v }
end.parse!

%i[project target file].each do |k|
  abort "Missing --#{k}" unless opts[k]
end

abort "Project not found: #{opts[:project]}" unless File.exist?(opts[:project])

project    = Xcodeproj::Project.open(opts[:project])
target     = project.targets.find { |t| t.name == opts[:target] }
abort "Target '#{opts[:target]}' not found." unless target

group_name = opts[:group] || opts[:target]
group      = project.main_group[group_name] || project.main_group
file_path  = opts[:file]
file_name  = File.basename(file_path)

# Drop any stale references to the same file at a different path.
project.main_group.recursive_children.each do |c|
  next unless c.is_a?(Xcodeproj::Project::Object::PBXFileReference)
  if File.basename(c.path.to_s) == file_name && c.path != file_path
    target.source_build_phase.remove_file_reference(c)
    c.remove_from_project
  end
end

existing = group.files.find { |f| f.path == file_path }

if existing
  in_build = target.source_build_phase.files_references.include?(existing)
  unless in_build
    target.add_file_references([existing])
    project.save
  end
  puts "[ok] #{file_path} ready in target '#{opts[:target]}'"
else
  ref = group.new_reference(file_path)
  ref.last_known_file_type = 'sourcecode.swift'
  target.add_file_references([ref])
  project.save
  puts "[ok] Added #{file_path} to target '#{opts[:target]}'"
end
