import Foundation

/// Where the playhead sits in a read, and where a scrub should land.
///
/// Chunks are not the same length. A selection is often one short chunk, or a
/// short chunk followed by a long one. Splitting the bar into equal slices
/// puts the thumb in the wrong place and drops a click into the wrong part.
/// When every chunk has a duration, the bar is time. Until then it stays an
/// even split, which is the only scale that does not invent a length.
public enum ReadProgress {
    public static func progress(index: Int, fraction: Double, count: Int, durations: [Int: Double]) -> Double {
        guard count > 0 else { return 0 }
        let clampedIndex = min(count - 1, max(0, index))
        let local = unit(fraction)
        if let lengths = lengthsIfComplete(durations, count: count) {
            let total = lengths.reduce(0, +)
            guard total > 0 else { return 0 }
            let before = lengths.prefix(clampedIndex).reduce(0, +)
            return min(1, (before + lengths[clampedIndex] * local) / total)
        }
        return min(1, (Double(clampedIndex) + local) / Double(count))
    }

    /// `progress` is 0...1 across the whole read. The fraction is 0...0.999
    /// inside the chosen chunk, so a click at the end stays on the last chunk.
    public static func locate(progress: Double, count: Int, durations: [Int: Double]) -> (index: Int, fraction: Double) {
        guard count > 0 else { return (0, 0) }
        let clamped = min(0.999, unit(progress))
        if let lengths = lengthsIfComplete(durations, count: count) {
            let total = lengths.reduce(0, +)
            var cursor = clamped * total
            for index in 0..<count {
                let length = lengths[index]
                if cursor < length || index == count - 1 {
                    let fraction = length > 0 ? min(0.999, max(0, cursor / length)) : 0
                    return (index, fraction)
                }
                cursor -= length
            }
        }
        let scaled = clamped * Double(count)
        let target = min(count - 1, Int(scaled))
        let local = min(0.999, max(0, scaled - Double(target)))
        return (target, local)
    }

    /// Positive finite duration for every chunk, or nil when any length is still unknown.
    private static func lengthsIfComplete(_ durations: [Int: Double], count: Int) -> [Double]? {
        guard count > 0 else { return nil }
        var lengths: [Double] = []
        lengths.reserveCapacity(count)
        for index in 0..<count {
            guard let length = durations[index], length.isFinite, length > 0 else { return nil }
            lengths.append(length)
        }
        return lengths
    }

    private static func unit(_ value: Double) -> Double {
        guard value.isFinite else { return 0 }
        return min(1, max(0, value))
    }
}
