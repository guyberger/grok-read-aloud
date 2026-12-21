import ReadAloudCore
import SwiftUI

/// The sentence on the panel, with the spoken word marked.
struct FollowSentence: View {
    var text: String
    var wordStart: Int
    var wordEnd: Int

    var body: some View {
        Text(styled)
            .font(.system(size: 16, weight: .regular))
            .foregroundStyle(.primary)
            .lineLimit(4)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var styled: AttributedString {
        let shown = text.isEmpty ? " " : text
        var attributed = AttributedString(shown)
        guard wordStart >= 0, wordEnd > wordStart,
              let range = SpokenWord.stringRange(in: shown, start: wordStart, end: wordEnd),
              let span = Range(range, in: attributed) else {
            return attributed
        }
        attributed[span].font = .system(size: 16, weight: .semibold)
        attributed[span].backgroundColor = ReadAloudColor.accent.opacity(0.22)
        return attributed
    }
}

/// The shared progress bar. A click seeks only while loading or playing.
struct ScrubBar: View {
    var progress: Double
    var active: Bool
    var onJump: (Double) -> Void

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.14))
                    .frame(height: 5)
                Capsule()
                    .fill(ReadAloudColor.accent)
                    .frame(width: max(0, proxy.size.width * min(1, max(0, progress))), height: 5)
            }
            .frame(maxHeight: .infinity, alignment: .center)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onEnded { value in
                        guard active, proxy.size.width > 0 else { return }
                        let fraction = min(0.999, max(0, value.location.x / proxy.size.width))
                        onJump(fraction)
                    }
            )
        }
        .frame(height: 14)
        .accessibilityLabel("Reading progress")
        .help(active ? "Jump to this point" : "")
    }
}
