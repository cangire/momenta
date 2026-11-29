Pod::Spec.new do |s|
  s.name           = 'MomentaCall'
  s.version        = '1.0.0'
  s.summary        = 'Momenta sesli sohbet: PushKit (VoIP push) + CallKit (sistem arama ekranı)'
  s.description    = 'Gelen birebir sesli sohbeti uygulama kapalıyken de telefon araması gibi gösterir.'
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
