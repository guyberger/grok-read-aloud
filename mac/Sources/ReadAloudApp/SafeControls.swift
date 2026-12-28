import AppKit
import SwiftUI

/// A control that looks like `label` and runs `action` from AppKit's mouseUp.
///
/// SwiftUI `Button` handles that mouseUp in `ButtonAction.callAsFunction`,
/// which calls `MainActor.assumeIsolated`. On macOS 26.7 the check dereferences
/// a null executor (`SIGSEGV` at 0x30) when AppKit delivers the click outside
/// a Swift task. This view never enters that path. The action itself runs
/// inside a main-actor task, so the call does not leave the executor unset
/// for the next control.
struct ClickControl<Label: View>: View {
    var enabled: Bool = true
    var helpText: String = ""
    var action: () -> Void
    @ViewBuilder var label: () -> Label

    var body: some View {
        label()
            .opacity(enabled ? 1 : 0.4)
            .overlay {
                ClickHit(enabled: enabled, action: action)
            }
            .modifier(ClickHelp(text: helpText))
            .accessibilityAddTraits(.isButton)
    }
}

private struct ClickHelp: ViewModifier {
    var text: String

    func body(content: Content) -> some View {
        if text.isEmpty {
            content
        } else {
            content.help(text).accessibilityLabel(text)
        }
    }
}

private struct ClickHit: NSViewRepresentable {
    var enabled: Bool
    var action: () -> Void

    func makeNSView(context: Context) -> ClickHitView {
        let view = ClickHitView()
        view.enabled = enabled
        view.onClick = action
        return view
    }

    func updateNSView(_ view: ClickHitView, context: Context) {
        view.enabled = enabled
        view.onClick = action
    }
}

private final class ClickHitView: NSView {
    var enabled = true
    var onClick: () -> Void = {}

    override var isOpaque: Bool { false }
    override var mouseDownCanMoveWindow: Bool { false }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func hitTest(_ point: NSPoint) -> NSView? {
        let local = superview.map { convert(point, from: $0) } ?? point
        return bounds.contains(local) ? self : nil
    }

    override func mouseDown(with event: NSEvent) {}

    override func mouseUp(with event: NSEvent) {
        let local = convert(event.locationInWindow, from: nil)
        guard enabled, bounds.contains(local) else { return }
        let action = onClick
        Task { @MainActor in
            action()
        }
    }
}

/// A full-width button that opens another surface. The whole row is the hit
/// target, and the chevron sits at the trailing edge.
struct NavigationRow: NSViewRepresentable {
    var title: String
    var action: () -> Void

    func makeCoordinator() -> MacButton.Coordinator {
        MacButton.Coordinator(action: action)
    }

    func makeNSView(context: Context) -> NSButton {
        let button = NSButton()
        button.setButtonType(.momentaryPushIn)
        button.isBordered = false
        button.alignment = .left
        button.imagePosition = .imageTrailing
        button.imageScaling = .scaleProportionallyDown
        button.font = .systemFont(ofSize: 13, weight: .semibold)
        button.target = context.coordinator
        button.action = #selector(MacButton.Coordinator.press(_:))
        button.setContentHuggingPriority(.defaultLow, for: .horizontal)
        button.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        apply(button)
        return button
    }

    func updateNSView(_ button: NSButton, context: Context) {
        context.coordinator.action = action
        apply(button)
    }

    private func apply(_ button: NSButton) {
        button.title = title
        let symbol = NSImage(systemSymbolName: "chevron.right", accessibilityDescription: nil)
        symbol?.isTemplate = true
        button.image = symbol
        button.image?.size = NSSize(width: 8, height: 11)
        button.contentTintColor = .secondaryLabelColor
    }
}

/// A push button backed by `NSButton`, for the menu bar.
///
/// Same crash as `ClickControl`: the action is an Objective-C click, not
/// `ButtonAction.callAsFunction`.
struct MacButton: NSViewRepresentable {
    var title: String
    var symbol: String? = nil
    var enabled: Bool = true
    var prominent: Bool = false
    var action: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(action: action)
    }

    func makeNSView(context: Context) -> NSButton {
        let button = NSButton()
        button.setButtonType(.momentaryPushIn)
        button.bezelStyle = .rounded
        button.target = context.coordinator
        button.action = #selector(Coordinator.press(_:))
        button.setContentHuggingPriority(.required, for: .vertical)
        apply(button)
        return button
    }

    func updateNSView(_ button: NSButton, context: Context) {
        context.coordinator.action = action
        apply(button)
    }

    private func apply(_ button: NSButton) {
        button.title = title
        button.isEnabled = enabled
        if let symbol, let image = NSImage(systemSymbolName: symbol, accessibilityDescription: title.isEmpty ? symbol : title) {
            button.image = image
            button.imagePosition = title.isEmpty ? .imageOnly : .imageLeading
            button.symbolConfiguration = NSImage.SymbolConfiguration(pointSize: 13, weight: .semibold)
        } else {
            button.image = nil
            button.imagePosition = .noImage
        }
        if prominent {
            button.bezelColor = NSColor(calibratedRed: 0.31, green: 0.275, blue: 0.898, alpha: 1)
            button.contentTintColor = .white
        } else {
            button.bezelColor = nil
            button.contentTintColor = nil
        }
    }

    final class Coordinator: NSObject {
        var action: () -> Void

        init(action: @escaping () -> Void) {
            self.action = action
        }

        @objc func press(_ sender: NSButton) {
            guard sender.isEnabled else { return }
            let action = action
            Task { @MainActor in
                action()
            }
        }
    }
}

/// Slider that does not go through SwiftUI's gesture button path.
struct MacSlider: NSViewRepresentable {
    @Binding var value: Double
    var range: ClosedRange<Double>
    var step: Double = 0.05

    func makeCoordinator() -> Coordinator {
        Coordinator(value: $value, step: step)
    }

    func makeNSView(context: Context) -> NSSlider {
        let slider = NSSlider(
            value: value,
            minValue: range.lowerBound,
            maxValue: range.upperBound,
            target: context.coordinator,
            action: #selector(Coordinator.changed(_:))
        )
        slider.isContinuous = true
        slider.controlSize = .small
        return slider
    }

    func updateNSView(_ slider: NSSlider, context: Context) {
        context.coordinator.value = $value
        context.coordinator.step = step
        slider.minValue = range.lowerBound
        slider.maxValue = range.upperBound
        if abs(slider.doubleValue - value) > 0.001 {
            slider.doubleValue = value
        }
    }

    final class Coordinator: NSObject {
        var value: Binding<Double>
        var step: Double

        init(value: Binding<Double>, step: Double) {
            self.value = value
            self.step = step
        }

        @objc func changed(_ sender: NSSlider) {
            let divisor = step > 0 ? step : 0.05
            let snapped = (sender.doubleValue / divisor).rounded() * divisor
            let binding = value
            Task { @MainActor in
                binding.wrappedValue = snapped
            }
        }
    }
}

/// Menu popup. SwiftUI `Picker` draws a button, and that button hits the same crash.
struct MacPopup: NSViewRepresentable {
    var items: [(id: String, title: String)]
    var selection: String
    var onSelect: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onSelect: onSelect)
    }

    func makeNSView(context: Context) -> NSPopUpButton {
        let popup = NSPopUpButton()
        popup.target = context.coordinator
        popup.action = #selector(Coordinator.pick(_:))
        popup.bezelStyle = .rounded
        popup.controlSize = .regular
        popup.setContentHuggingPriority(.defaultLow, for: .horizontal)
        apply(popup, coordinator: context.coordinator)
        return popup
    }

    func updateNSView(_ popup: NSPopUpButton, context: Context) {
        context.coordinator.onSelect = onSelect
        apply(popup, coordinator: context.coordinator)
    }

    private func apply(_ popup: NSPopUpButton, coordinator: Coordinator) {
        let signature = items.map { "\($0.id)\u{1f}\($0.title)" }.joined(separator: "\u{1e}")
        if coordinator.signature != signature {
            coordinator.signature = signature
            popup.removeAllItems()
            for item in items {
                popup.addItem(withTitle: item.title)
                popup.lastItem?.representedObject = item.id
            }
        }
        if let index = items.firstIndex(where: { $0.id == selection }) {
            popup.selectItem(at: index)
        }
    }

    final class Coordinator: NSObject {
        var onSelect: (String) -> Void
        var signature = ""

        init(onSelect: @escaping (String) -> Void) {
            self.onSelect = onSelect
        }

        @objc func pick(_ sender: NSPopUpButton) {
            guard let id = sender.selectedItem?.representedObject as? String else { return }
            let onSelect = onSelect
            Task { @MainActor in
                onSelect(id)
            }
        }
    }
}

/// Checkbox. A SwiftUI `Toggle` is a button on macOS.
struct MacToggle: NSViewRepresentable {
    var title: String
    @Binding var isOn: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(isOn: $isOn)
    }

    func makeNSView(context: Context) -> NSButton {
        let button = NSButton(checkboxWithTitle: title, target: context.coordinator, action: #selector(Coordinator.flip(_:)))
        button.setContentHuggingPriority(.defaultLow, for: .horizontal)
        apply(button)
        return button
    }

    func updateNSView(_ button: NSButton, context: Context) {
        context.coordinator.isOn = $isOn
        apply(button)
    }

    private func apply(_ button: NSButton) {
        button.title = title
        button.state = isOn ? .on : .off
        button.allowsMixedState = false
    }

    final class Coordinator: NSObject {
        var isOn: Binding<Bool>

        init(isOn: Binding<Bool>) {
            self.isOn = isOn
        }

        @objc func flip(_ sender: NSButton) {
            let binding = isOn
            let next = sender.state == .on
            Task { @MainActor in
                binding.wrappedValue = next
            }
        }
    }
}
