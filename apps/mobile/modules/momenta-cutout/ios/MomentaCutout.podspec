Pod::Spec.new do |s|
  s.name           = 'MomentaCutout'
  s.version        = '1.0.0'
  s.summary        = 'Momenta editör: fotoğraftaki kişiyi / nesneyi arka plandan ayırma'
  s.description    = 'Vision ile cihazda çalışır; fotoğraf telefondan çıkmaz.'
  s.author         = 'Momenta'
  s.homepage       = 'https://momenta.app'
  s.license        = { type: 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,swift}'
end
