import Foundation

/// Voices shipped with the extension, used until the live list is fetched.
/// Identifiers match `FALLBACK_VOICES` in `src/common/settings.js`.
public struct Voice: Equatable, Sendable, Identifiable {
    public var voiceId: String
    public var name: String

    public var id: String { voiceId }

    public init(voiceId: String, name: String) {
        self.voiceId = voiceId
        self.name = name
    }
}

public struct SpeechLanguage: Equatable, Sendable, Identifiable {
    public var code: String
    public var label: String

    public var id: String { code }

    public init(code: String, label: String) {
        self.code = code
        self.label = label
    }
}

public enum VoiceCatalog {
    public static let `default` = "eve"
    public static let defaultLanguage = "en"

    public static let fallback: [Voice] = [
        Voice(voiceId: "eve", name: "Eve"),
        Voice(voiceId: "ara", name: "Ara"),
        Voice(voiceId: "rex", name: "Rex"),
        Voice(voiceId: "carina", name: "Carina"),
        Voice(voiceId: "orion", name: "Orion"),
        Voice(voiceId: "luna", name: "Luna"),
        Voice(voiceId: "iris", name: "Iris"),
        Voice(voiceId: "altair", name: "Altair"),
        Voice(voiceId: "zenith", name: "Zenith"),
        Voice(voiceId: "perseus", name: "Perseus"),
        Voice(voiceId: "helios", name: "Helios"),
        Voice(voiceId: "celeste", name: "Celeste"),
        Voice(voiceId: "sirius", name: "Sirius"),
    ]

    public static let languages: [SpeechLanguage] = [
        SpeechLanguage(code: "auto", label: "Auto-detect"),
        SpeechLanguage(code: "en", label: "English"),
        SpeechLanguage(code: "ar-EG", label: "Arabic (Egypt)"),
        SpeechLanguage(code: "ar-SA", label: "Arabic (Saudi Arabia)"),
        SpeechLanguage(code: "ar-AE", label: "Arabic (UAE)"),
        SpeechLanguage(code: "bn", label: "Bengali"),
        SpeechLanguage(code: "zh", label: "Chinese (Simplified)"),
        SpeechLanguage(code: "fr", label: "French"),
        SpeechLanguage(code: "de", label: "German"),
        SpeechLanguage(code: "hi", label: "Hindi"),
        SpeechLanguage(code: "id", label: "Indonesian"),
        SpeechLanguage(code: "it", label: "Italian"),
        SpeechLanguage(code: "ja", label: "Japanese"),
        SpeechLanguage(code: "ko", label: "Korean"),
        SpeechLanguage(code: "pt-BR", label: "Portuguese (Brazil)"),
        SpeechLanguage(code: "pt-PT", label: "Portuguese (Portugal)"),
        SpeechLanguage(code: "ru", label: "Russian"),
        SpeechLanguage(code: "es-MX", label: "Spanish (Mexico)"),
        SpeechLanguage(code: "es-ES", label: "Spanish (Spain)"),
        SpeechLanguage(code: "tr", label: "Turkish"),
        SpeechLanguage(code: "vi", label: "Vietnamese"),
    ]

    public static func names(for voices: [Voice], ensuring voiceId: String) -> [Voice] {
        if voices.contains(where: { $0.voiceId == voiceId }) { return voices }
        return [Voice(voiceId: voiceId, name: voiceId)] + voices
    }
}
