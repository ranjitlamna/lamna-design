# frozen_string_literal: true

require 'sketchup.rb'
require 'extensions.rb'

module LamnaImport
  EXTENSION = SketchupExtension.new(
    'Lamna Import',
    File.join(__dir__, 'lamna_import', 'extension.rb')
  )
  EXTENSION.description = 'Import pinned IFC exports from Lamna Design'
  EXTENSION.version     = '1.2.0'
  EXTENSION.copyright   = 'Lamna Design'
  EXTENSION.creator     = 'InterioFlow'

  Sketchup.register_extension(EXTENSION, true)
end
