// Speech to text for the chat's mic button, with Apple's on-device recogniser (macOS 26+).
// Audio is only ever held in memory: nothing is written, sent or downloaded. Output is one JSON object per line.
//   fanout-speech --check              can it run here, and in which English
//   fanout-speech                      listen to the microphone until stdin closes
//   fanout-speech --file <audio>       transcribe a file (for tests)
import AVFoundation
import Foundation
import Speech

func emit(_ object: [String: String]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}
func fail(_ code: String, _ message: String) -> Never {
    emit(["type": "error", "code": code, "message": message])
    exit(1)
}

/// The installed English closest to the user's own; never one that would need a download.
@available(macOS 26.0, *)
func englishLocale() async -> Locale? {
    let installed = await SpeechTranscriber.installedLocales.map { $0.identifier(.bcp47) }
    let preferred = Locale.preferredLanguages.filter { $0.hasPrefix("en") }
    // South Asian English has one installed model close to it.
    let near = preferred.contains { ["en-PK", "en-BD", "en-LK"].contains($0) } ? ["en-IN"] : []
    let wanted = preferred + near + ["en-US", "en-GB"]
    let pick = wanted.first { installed.contains($0) } ?? installed.first { $0.hasPrefix("en") }
    return pick.map { Locale(identifier: $0) }
}

@available(macOS 26.0, *)
final class Transcript {
    private var done = ""
    private var pending = ""
    var text: String { (done + pending).trimmingCharacters(in: .whitespaces) }
    func add(_ piece: String, final: Bool) {
        if final { done += piece; pending = "" } else { pending = piece }
    }
}

@available(macOS 26.0, *)
func run(file: String?) async throws {
    guard SpeechTranscriber.isAvailable, let locale = await englishLocale() else {
        fail("no-model", "No English dictation model is installed. Turn on Dictation in System Settings, Keyboard, then try again.")
    }
    let transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
    let analyzer = SpeechAnalyzer(modules: [transcriber])
    let transcript = Transcript()
    let reader = Task {
        for try await result in transcriber.results {
            transcript.add(String(result.text.characters), final: result.isFinal)
            emit(["type": "text", "text": transcript.text])
        }
    }

    if let file {
        let audio = try AVAudioFile(forReading: URL(fileURLWithPath: file))
        if let last = try await analyzer.analyzeSequence(from: audio) { try await analyzer.finalizeAndFinish(through: last) }
    } else {
        guard await AVCaptureDevice.requestAccess(for: .audio) else {
            fail("denied", "Fanout may not use the microphone. Allow it in System Settings, Privacy & Security, Microphone.")
        }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else { fail("audio", "No usable audio format.") }
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let source = input.outputFormat(forBus: 0)
        guard source.sampleRate > 0, let converter = AVAudioConverter(from: source, to: format) else { fail("no-mic", "No microphone was found.") }
        converter.primeMethod = .none
        let (stream, feed) = AsyncStream<AnalyzerInput>.makeStream()
        input.installTap(onBus: 0, bufferSize: 4096, format: source) { buffer, _ in
            let frames = AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / source.sampleRate) + 1
            guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return }
            var given = false
            var problem: NSError?
            converter.convert(to: out, error: &problem) { _, status in
                status.pointee = given ? .noDataNow : .haveData
                defer { given = true }
                return given ? nil : buffer
            }
            if problem == nil && out.frameLength > 0 { feed.yield(AnalyzerInput(buffer: out)) }
        }
        try await analyzer.start(inputSequence: stream)
        try engine.start()
        emit(["type": "ready", "locale": locale.identifier(.bcp47)])
        // The app closes stdin to stop.
        await withCheckedContinuation { (stopped: CheckedContinuation<Void, Never>) in
            DispatchQueue.global().async {
                while readLine() != nil {}
                stopped.resume()
            }
        }
        input.removeTap(onBus: 0)
        engine.stop()
        feed.finish()
        try await analyzer.finalizeAndFinishThroughEndOfInput()
    }
    try await reader.value
    emit(["type": "done", "text": transcript.text])
}

let args = Array(CommandLine.arguments.dropFirst())
Task {
    guard #available(macOS 26.0, *) else { fail("old-macos", "The mic button needs macOS 26 or later.") }
    if args.first == "--check" {
        if SpeechTranscriber.isAvailable, let locale = await englishLocale() { emit(["type": "ok", "locale": locale.identifier(.bcp47)]) } else { emit(["type": "no"]) }
        exit(0)
    }
    do {
        try await run(file: args.first == "--file" && args.count == 2 ? args[1] : nil)
        exit(0)
    } catch {
        fail("failed", error.localizedDescription)
    }
}
dispatchMain()
