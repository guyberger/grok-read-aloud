import Foundation
import JavaScriptCore

/// One spoken chunk, after the unplayed lead-in has been measured.
/// One span from the shared timing track: the word or sentence `wordAt` / `sentenceAt` chose.
public struct TimingSpan: Equatable, Sendable {
    public var text: String
    public var start: Int
    public var end: Int

    public init(text: String, start: Int, end: Int) {
        self.text = text
        self.start = start
        self.end = end
    }
}

public struct PreparedSpeech: Equatable, Sendable {
    public var lead: Double
    public var duration: Double
    /// The timing track, as JSON, so a later `sentenceAt` uses the same object.
    public var trackJSON: String

    public init(lead: Double, duration: Double, trackJSON: String) {
        self.lead = lead
        self.duration = duration
        self.trackJSON = trackJSON
    }
}

public enum ReadingEngineError: Error {
    /// The engine file is missing, or a call did not return a usable result.
    /// The message is fixed so a page or a key cannot leak out of JavaScript.
    case unavailable
}

/// Where `reading-engine.js` is loaded from.
///
/// The installed app keeps the file in the bundle. A test or `swift run`
/// from a checkout uses the source tree when that copy is missing or does
/// not carry the engine marker.
public enum EngineSource {
    public static let marker = "__readAloudEngine"

    public static func text(bundle: Bundle, fallback: URL) throws -> String {
        if let url = bundle.url(forResource: "reading-engine", withExtension: "js"),
           let script = try? String(contentsOf: url, encoding: .utf8),
           script.contains(marker) {
            return script
        }
        guard let script = try? String(contentsOf: fallback, encoding: .utf8),
              script.contains(marker) else {
            throw ReadingEngineError.unavailable
        }
        return script
    }
}

/// The shared reading engine, evaluated in JavaScriptCore.
///
/// This is the same `src/engine/reading-engine.js` the extension injects.
/// Chunking, the speech request, word timing, and the pitch-preserving
/// stretch all go through `host.call` or `stretchSync`. The Swift chunker
/// is not on this path.
public final class ReadingEngine: @unchecked Sendable {
    public static let shared = ReadingEngine()

    private let lock = NSLock()
    private var context: JSContext?
    private var trapped = false

    public init() {}

    public func prepareText(_ text: String) throws -> String {
        let reply = try call("prepareText", ["text": text])
        return reply["text"] as? String ?? ""
    }

    public func plan(text: String, maxChars: Int, firstChars: Int) throws -> [SpeechChunk] {
        let reply = try call("plan", [
            "text": text,
            "maxChars": maxChars,
            "firstChars": firstChars,
        ])
        let rows = reply["chunks"] as? [[String: Any]] ?? []
        return rows.map { row in
            SpeechChunk(
                index: int(row["index"]),
                start: int(row["start"]),
                end: int(row["end"]),
                text: row["text"] as? String ?? "",
                context: row["context"] as? String ?? ""
            )
        }
    }

    public func sentences(in text: String) throws -> [String] {
        let reply = try call("sentences", ["text": text])
        let rows = reply["sentences"] as? [[String: Any]] ?? []
        return rows.compactMap { row in
            let sentence = (row["text"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return sentence.isEmpty ? nil : sentence
        }
    }

    /// The JSON body of `POST /v1/tts`. Speed is 1. There is no pitch field.
    public func speechRequest(
        text: String,
        voiceId: String,
        language: String,
        sampleRate: Int,
        bitRate: Int
    ) throws -> [String: Any] {
        let reply = try call("speechRequest", [
            "text": text,
            "voiceId": voiceId,
            "language": language,
            "sampleRate": sampleRate,
            "bitRate": bitRate,
        ])
        return reply["body"] as? [String: Any] ?? [:]
    }

    public func prepare(
        submission: String,
        context: String,
        graphChars: [String]?,
        graphTimes: [[Double]]?,
        duration: Double,
        globalStart: Int
    ) throws -> PreparedSpeech {
        var input: [String: Any] = [
            "submission": submission,
            "context": context,
            "duration": duration,
            "globalStart": globalStart,
        ]
        if let graphChars { input["graphChars"] = graphChars }
        if let graphTimes { input["graphTimes"] = graphTimes }
        let reply = try call("prepare", input)
        let track = reply["track"] as? [String: Any] ?? [:]
        let trackData = try JSONSerialization.data(withJSONObject: track)
        let trackJSON = String(data: trackData, encoding: .utf8) ?? "{}"
        return PreparedSpeech(
            lead: number(track["lead"]) ?? 0,
            duration: number(track["duration"]) ?? 0,
            trackJSON: trackJSON
        )
    }

    /// The sentence the timing track says is being spoken, trimmed for the panel.
    public func sentenceText(trackJSON: String, time: Double) throws -> String {
        try sentenceSpan(trackJSON: trackJSON, time: time)?.text
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }

    /// The word `wordAt` returns for this track. Indexes belong to the document string.
    public func wordSpan(trackJSON: String, time: Double) throws -> TimingSpan? {
        try span(operation: "wordAt", key: "word", trackJSON: trackJSON, time: time)
    }

    /// The sentence `sentenceAt` returns, including the indexes the highlight paints.
    public func sentenceSpan(trackJSON: String, time: Double) throws -> TimingSpan? {
        try span(operation: "sentenceAt", key: "sentence", trackJSON: trackJSON, time: time)
    }

    private func span(operation: String, key: String, trackJSON: String, time: Double) throws -> TimingSpan? {
        guard let data = trackJSON.data(using: .utf8),
              let track = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        let reply = try call(operation, ["track": track, "time": time])
        guard let row = reply[key] as? [String: Any] else { return nil }
        return TimingSpan(
            text: row["text"] as? String ?? "",
            start: int(row["start"]),
            end: int(row["end"])
        )
    }

    /// Time-stretch mono samples. The rate changes duration only. Pitch is not an argument.
    public func stretch(samples: [Float], rate: Double, sampleRate: Double) throws -> [Float] {
        if samples.isEmpty { return [] }
        var bytes = Data(count: samples.count * MemoryLayout<Float>.size)
        bytes.withUnsafeMutableBytes { raw in
            samples.withUnsafeBufferPointer { source in
                guard let destination = raw.baseAddress, let from = source.baseAddress else { return }
                destination.copyMemory(from: from, byteCount: raw.count)
            }
        }
        let encoded = bytes.base64EncodedString()
        let out = try withContext { context in
            self.trapped = false
            context.exception = nil
            let value = context.objectForKeyedSubscript("__readAloudStretchPCM")?
                .call(withArguments: [encoded, rate, sampleRate])
            if self.trapped || context.exception != nil {
                self.trapped = false
                context.exception = nil
                throw ReadingEngineError.unavailable
            }
            return value?.toString() ?? ""
        }
        guard let data = Data(base64Encoded: out), data.count >= MemoryLayout<Float>.size,
              data.count.isMultiple(of: MemoryLayout<Float>.size) else {
            throw ReadingEngineError.unavailable
        }
        var stretched = [Float](repeating: 0, count: data.count / MemoryLayout<Float>.size)
        stretched.withUnsafeMutableBytes { raw in
            data.copyBytes(to: raw)
        }
        return stretched
    }

    private func call(_ operation: String, _ input: [String: Any]) throws -> [String: Any] {
        let payload = try JSONSerialization.data(withJSONObject: input)
        guard let json = String(data: payload, encoding: .utf8) else {
            throw ReadingEngineError.unavailable
        }
        let text = try withContext { context -> String in
            self.trapped = false
            context.exception = nil
            guard let engine = context.objectForKeyedSubscript("__readAloudEngine"),
                  let host = engine.objectForKeyedSubscript("host"),
                  let call = host.objectForKeyedSubscript("call") else {
                throw ReadingEngineError.unavailable
            }
            let value = call.call(withArguments: [operation, json])
            if self.trapped || context.exception != nil {
                self.trapped = false
                context.exception = nil
                throw ReadingEngineError.unavailable
            }
            return value?.toString() ?? ""
        }
        guard let raw = text.data(using: .utf8),
              let object = try JSONSerialization.jsonObject(with: raw) as? [String: Any] else {
            throw ReadingEngineError.unavailable
        }
        if bool(object["ok"]) == false {
            throw ReadingEngineError.unavailable
        }
        return object
    }

    private func withContext<T>(_ body: (JSContext) throws -> T) throws -> T {
        lock.lock()
        defer { lock.unlock() }
        let context = try loadLocked()
        return try body(context)
    }

    private func loadLocked() throws -> JSContext {
        if let context { return context }
        guard let context = JSContext() else { throw ReadingEngineError.unavailable }
        context.exceptionHandler = { [weak self] _, _ in
            self?.trapped = true
        }
        context.evaluateScript(try sourceText())
        context.evaluateScript(Self.bridge)
        guard let installed = context.objectForKeyedSubscript("__readAloudEngine"),
              !installed.isUndefined,
              !installed.isNull,
              !trapped,
              context.exception == nil else {
            trapped = false
            context.exception = nil
            throw ReadingEngineError.unavailable
        }
        self.context = context
        return context
    }

    /// The installed app carries the file in Resources. A test or a `swift run`
    /// from this checkout falls through to the source tree.
    private func sourceText() throws -> String {
        let fallback = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("src/engine/reading-engine.js")
        return try EngineSource.text(bundle: Bundle.main, fallback: fallback)
    }

    private func int(_ value: Any?) -> Int {
        if let number = value as? Int { return number }
        if let number = value as? NSNumber { return number.intValue }
        return 0
    }

    private func number(_ value: Any?) -> Double? {
        if let number = value as? Double { return number }
        if let number = value as? Int { return Double(number) }
        if let number = value as? NSNumber { return number.doubleValue }
        return nil
    }

    private func bool(_ value: Any?) -> Bool? {
        if let flag = value as? Bool { return flag }
        if let number = value as? NSNumber { return number.boolValue }
        return nil
    }

    /// PCM in and out as base64, so a chunk is one string rather than one
    /// JavaScript number per sample. Little-endian Float32, which is what
    /// this Mac and `Float32Array` both use.
    private static let bridge = """
    function bytesFromBase64(b64) {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      const table = new Uint8Array(128);
      table.fill(255);
      for (let i = 0; i < alphabet.length; i += 1) table[alphabet.charCodeAt(i)] = i;
      const clean = String(b64).replace(/[^A-Za-z0-9+/]/g, "");
      const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
      let n = 0;
      for (let i = 0; i < clean.length; i += 4) {
        const a = table[clean.charCodeAt(i)];
        const b = table[clean.charCodeAt(i + 1)];
        const c = i + 2 < clean.length ? table[clean.charCodeAt(i + 2)] : 0;
        const d = i + 3 < clean.length ? table[clean.charCodeAt(i + 3)] : 0;
        const triple = (a << 18) | (b << 12) | (c << 6) | d;
        out[n] = (triple >> 16) & 255;
        n += 1;
        if (i + 2 < clean.length) {
          out[n] = (triple >> 8) & 255;
          n += 1;
        }
        if (i + 3 < clean.length) {
          out[n] = triple & 255;
          n += 1;
        }
      }
      return out.subarray(0, n);
    }

    function base64FromBytes(bytes) {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      let out = "";
      for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
        const triple = (a << 16) | (b << 8) | c;
        out += alphabet[(triple >> 18) & 63];
        out += alphabet[(triple >> 12) & 63];
        out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : "=";
        out += i + 2 < bytes.length ? alphabet[triple & 63] : "=";
      }
      return out;
    }

    globalThis.__readAloudStretchPCM = function (b64, rate, sampleRate) {
      const raw = bytesFromBase64(b64);
      const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
      const stretched = globalThis.__readAloudEngine.stretch.stretchSync(samples, rate, sampleRate);
      const bytes = new Uint8Array(stretched.buffer, stretched.byteOffset, stretched.byteLength);
      return base64FromBytes(bytes);
    };
    """
}
